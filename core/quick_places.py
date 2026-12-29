"""Read where a person will be, from plain words: "home 3 to 17 January", "studio 11 to 19 mon to fri for 3 weeks",
"home thursday until 14:00". Fixed patterns, no model."""

import re
from datetime import date, timedelta

from .clock import monday
from .quick_days import MONTH, MONTHS, WEEKDAY, WEEKDAYS, take_day, take_weekday
from .quick_line import Line, whole_words

NAMES_OF_NO_PLACE = ("no place", "away")
WORDS_OF_NO_MEANING = re.compile(
    r"(?<!\w)(at|in|the|from|until|till|i|am|i'm|we|are|my|on|be|will|going|to|and|stay|,|\.)(?!\w)", re.IGNORECASE
)
TO = r"\s*(?:-|–|to|until|till)\s*"
DAY = r"(\d{1,2})(?:st|nd|rd|th)?"
MONTH_NAME = rf"({MONTH})\.?"

DAYS_OF_ONE_MONTH = whole_words(rf"(?:from\s+)?{DAY}{TO}{DAY}\s+(?:of\s+)?{MONTH_NAME}(?:\s+(20\d\d))?")
MONTH_THEN_DAYS = whole_words(rf"(?:from\s+)?{MONTH_NAME}\s+{DAY}{TO}{DAY}(?:,?\s+(20\d\d))?")
WHOLE_MONTH = whole_words(rf"(?:all\s+of\s+|all\s+|in\s+)?({MONTH})(?:\s+(20\d\d))?")
WHOLE_WEEK = whole_words(r"(this|next)\s+week")
WEEKEND = whole_words(r"(?:this\s+|the\s+|next\s+)?weekend")
NUMBERS = {"a": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "eight": 8}
SOME_TIME = whole_words(rf"for\s+(\d{{1,3}}|{'|'.join(NUMBERS)})\s+(days?|weeks?|months?)")
WORKDAYS = whole_words(r"(?:on\s+|every\s+)?(?:weekdays?|workdays?|working\s+days?)")
WEEKDAYS_IN_A_ROW = whole_words(rf"(?:from\s+|every\s+)?({WEEKDAY}){TO}({WEEKDAY})")
EACH_WEEKDAY = whole_words(rf"(?:every|each|on)?\s*((?:{WEEKDAY})s(?:(?:\s*,\s*|\s+and\s+)(?:{WEEKDAY})s)*)")
EVERY = whole_words(rf"(?:every|each)\s+((?:{WEEKDAY})(?:(?:\s*,\s*|\s+and\s+)(?:{WEEKDAY}))*)")
UNTIL = re.compile(r"(?<!\w)(?:-|–|to|until|till)\s*$", re.IGNORECASE)

HOUR = r"(\d{1,2})(?:[:.]([0-5]\d))?\s?(am|pm)?"
HOURS = whole_words(rf"(?:from\s+)?{HOUR}{TO}{HOUR}")
UNTIL_HOUR = whole_words(rf"(?:until|till)\s+{HOUR}")
FROM_HOUR = whole_words(rf"(?:from|after|at)\s+{HOUR}")
END_OF_THE_DAY = "24:00"


def read(text, now, places):
    """{place, first, last, hours, weekdays, unknown}. What the words do not say is None. `unknown`: the words that are
    left, for example the name of a place that is not in the calendar yet."""
    line = Line(text, ())
    today = now.date()
    place = _take_place(line, places)
    weekdays, first_weekday = _take_weekdays(line, today)
    first, last = _take_days(line, now)
    length = line.take("length", SOME_TIME, _length)
    hours = _take_hours(line)
    if first is None and first_weekday is None:
        first = take_weekday(line, today)
    first = first or first_weekday or (today if length else None)
    if first and weekdays:
        first = next(day for day in _days_from(first) if day.weekday() in weekdays)
    if first and not last:
        last = _last_day(first, length, weekdays)
    rest = WORDS_OF_NO_MEANING.sub(" ", line.rest() or "")
    return {
        "place": place["id"] if place else None,
        "is_no_place": bool(place) and place["id"] is None,
        "first": str(first) if first else None,
        "last": str(last) if last else None,
        "hours": hours,
        "weekdays": weekdays,
        "unknown": " ".join(rest.split()) or None,
    }


def _take_place(line, places):
    """The longest name first: "Home office" is not "Home"."""
    known = sorted(places, key=lambda place: -len(place["name"]))
    for place in [*known, *({"id": None, "name": name} for name in NAMES_OF_NO_PLACE)]:
        pattern = re.compile(rf"(?<!\w){re.escape(place['name'])}(?!\w)", re.IGNORECASE)
        if line.take("place", pattern, lambda _: True):
            return place
    return None


def _take_weekdays(line, today):
    """(the days of the week, the first of them that comes)"""
    readers = ((WORKDAYS, _workdays), (WEEKDAYS_IN_A_ROW, _in_a_row), (EVERY, _named), (EACH_WEEKDAY, _named))
    for pattern, days_of in readers:
        found = line.take("weekdays", pattern, days_of)
        if found:
            ahead = min((weekday - today.weekday()) % 7 for weekday in found)
            return found, today + timedelta(days=ahead)
    return None, None


def _workdays(_):
    return list(range(5))


def _in_a_row(found):
    first, last = (WEEKDAYS[name.lower()] for name in found.groups())
    return sorted((first + more) % 7 for more in range((last - first) % 7 + 1))


def _named(found):
    names = re.findall(WEEKDAY, found[1], re.IGNORECASE)
    return sorted({WEEKDAYS[name.lower()] for name in names})


def _take_days(line, now):
    """(first, last), and None for what is not there."""
    today = now.date()
    readers = (
        (DAYS_OF_ONE_MONTH, lambda found: _between(found[1], found[2], found[3], found[4], today)),
        (MONTH_THEN_DAYS, lambda found: _between(found[2], found[3], found[1], found[4], today)),
        (WHOLE_WEEK, lambda found: _whole_week(found, today)),
        (WEEKEND, lambda _: _weekend(today)),
    )
    for pattern, days_of in readers:
        found = line.take("days", pattern, days_of)
        if found:
            return found
    first, last = _first_and_last(line, now)
    if first is None:
        return line.take("days", WHOLE_MONTH, lambda found: _whole_month(found, today)) or (None, None)
    return first, last


def _first_and_last(line, now):
    """Two days after each other: "14 january to 2 february". One day after "until" is the last one."""
    one, at_one = _take_with_its_place(line, now)
    if one is None:
        return None, None
    other, at_other = _take_with_its_place(line, now)
    if other is None:
        return (now.date(), one) if UNTIL.search(line.text[:at_one]) else (one, None)
    first, last = (one, other) if at_one < at_other else (other, one)
    if last < first:
        last = _a_year_later(last)
    return first, last


def _take_with_its_place(line, now):
    count = len(line.pieces)
    day, _ = take_day(line, now)
    day = day or take_weekday(line, now.date())
    return (day, line.pieces[-1]["at"]) if len(line.pieces) > count else (None, None)


def _between(first, last, month, year, today):
    """Without a year it is the time that is not over yet."""
    number = MONTHS[month.lower()]
    for candidate in [int(year)] if year else (today.year, today.year + 1):
        begin, end = _date(candidate, number, first), _date(candidate, number, last)
        if begin and end and begin <= end and (year or end >= today):
            return begin, end
    return None


def _whole_month(found, today):
    is_part_of_a_date = found.string[: found.start()].rstrip()[-1:].isdigit()  # "31 February" is not a month
    if is_part_of_a_date:
        return None
    month = MONTHS[found[1].lower()]
    year = int(found[2]) if found[2] else today.year + (month < today.month)
    after = date(year + month // 12, month % 12 + 1, 1)
    return max(date(year, month, 1), today if not found[2] else date.min), after - timedelta(days=1)


def _whole_week(found, today):
    is_next = found[1].lower() == "next"
    first = monday(today) + timedelta(weeks=is_next)
    return max(first, today), first + timedelta(days=6)


def _weekend(today):
    saturday = monday(today) + timedelta(days=5)
    return max(saturday, today), saturday + timedelta(days=1)


def _length(found):
    number = NUMBERS.get(found[1].lower()) or int(found[1])
    unit = found[2].lower()
    if unit.startswith("month"):
        return timedelta(days=30 * number) if number else None
    return timedelta(days=number * (7 if unit.startswith("week") else 1)) or None


def _days_from(day):
    return (day + timedelta(days=ahead) for ahead in range(7))


def _last_day(first, length, weekdays):
    """ "Mon to Fri for 3 weeks" ends on the third Friday, and without a length on the first one."""
    if length:
        end = first + length
    elif weekdays:
        end = first + timedelta(days=7)
    else:
        return first
    days = (end - timedelta(days=back) for back in range(1, 8))
    return next(day for day in days if not weekdays or day.weekday() in weekdays)


def _take_hours(line):
    found = line.take("hours", HOURS, _hours_between)
    if found:
        return found
    until = line.take("hours", UNTIL_HOUR, lambda found: _hour(*found.groups()))
    if until:
        return ["00:00", until]
    begin = line.take("hours", FROM_HOUR, lambda found: _hour(*found.groups()))
    return [begin, END_OF_THE_DAY] if begin else None


def _hours_between(found):
    begin = _hour(found[1], found[2], found[3] or _same_half(found))
    end = _hour(*found.groups()[3:])
    return [begin, end] if begin and end and begin < end else None


def _same_half(found):
    """ "3 to 5pm" begins at 3 pm, and "11 to 3pm" at 11 am."""
    is_same = found[6] and int(found[1]) % 12 < int(found[4]) % 12
    return found[6] if is_same else found[6] and "am"


def _hour(hour, minute, half):
    number = int(hour)
    if half:
        if not 1 <= number <= 12:
            return None
        number = number % 12 + (12 if half.lower() == "pm" else 0)
    if number == 24 and not int(minute or 0):
        return END_OF_THE_DAY
    return f"{number:02}:{minute or '00'}" if number < 24 else None


def _date(year, month, day):
    try:
        return date(year, month, int(day))
    except ValueError:
        return None


def _a_year_later(day):
    return _date(day.year + 1, day.month, day.day) or date(day.year + 1, 2, 28)

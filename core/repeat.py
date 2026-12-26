"""Repeats: the part of RFC 5545 (RRULE) that a personal calendar needs.

FREQ (DAILY, WEEKLY, MONTHLY, YEARLY), INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY, BYMONTH, BYSETPOS, WKST.
An item comes at most one time a day. So the day is the name of an occurrence, and a rule that repeats each
hour is refused. The first day always counts, also if the rule does not name it."""

import calendar
import re
from datetime import date, timedelta

from . import clock
from .clock import Wrong

DAYS = ("MO", "TU", "WE", "TH", "FR", "SA", "SU")
FREQ = ("DAILY", "WEEKLY", "MONTHLY", "YEARLY")
WEEKDAY = re.compile(r"([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)")
END = date(2200, 1, 1)
MOST_PERIODS = 40_000
MOST_EMPTY_PERIODS = 2000


def _read_last_day(value):
    """Some programs write the year 9999 for a repeat without an end."""
    return min(END, date(int(value[:4]), int(value[4:6]), int(value[6:8])))


def _read_numbers(value):
    return [int(number) for number in value.split(",")]


def _read_weekdays(value):
    """[(position, weekday)]: "MO" is (0, 0), each Monday. "2MO" is (2, 0), the second one. "-1FR" is (-1, 4)."""
    found = [WEEKDAY.fullmatch(one) for one in value.split(",")]
    if None in found:
        raise ValueError
    return [(int(match[1] or 0), DAYS.index(match[2])) for match in found]


READERS = {
    "FREQ": str,
    "INTERVAL": int,
    "COUNT": int,
    "UNTIL": _read_last_day,
    "BYDAY": _read_weekdays,
    "BYMONTHDAY": _read_numbers,
    "BYMONTH": _read_numbers,
    "BYSETPOS": _read_numbers,
    "WKST": DAYS.index,
}


def read(text):
    """Read a rule into a dict, or stop with Wrong."""
    text = str(text).strip().upper().removeprefix("RRULE:")
    if len(text) > 300:
        raise Wrong("the repeat rule is too long")
    rule = {
        "freq": None,
        "interval": 1,
        "count": None,
        "until": None,
        "byday": [],
        "bymonthday": [],
        "bymonth": [],
        "bysetpos": [],
        "wkst": 0,
    }
    for part in filter(None, text.split(";")):
        name, _, value = part.partition("=")
        if name not in READERS:
            raise Wrong(f"this calendar does not know {name[:30]} in a repeat")
        try:
            rule[name.lower()] = READERS[name](value)
        except ValueError:
            raise Wrong(f"not a repeat rule: {text[:80]}") from None
    _check(rule)
    return rule


def _check(rule):
    if rule["freq"] not in FREQ:
        raise Wrong(f"this calendar does not repeat {str(rule['freq'])[:20].lower()}")
    numbers_fit = (
        1 <= rule["interval"] <= 1000
        and (rule["count"] is None or 1 <= rule["count"] <= 10000)
        and all(1 <= month <= 12 for month in rule["bymonth"])
        and all(1 <= abs(day) <= 31 for day in rule["bymonthday"])
        and all(1 <= abs(position) <= 366 for position in rule["bysetpos"])
    )
    if not numbers_fit:
        raise Wrong("the numbers of the repeat are out of range")
    has_position = any(position for position, _ in rule["byday"])
    if has_position and rule["freq"] in ("DAILY", "WEEKLY"):
        raise Wrong('"the second Monday" needs a repeat each month or each year')


def write(rule):
    """The text of a rule. read(write(rule)) gives the same rule."""
    parts = {
        "FREQ": rule["freq"],
        "INTERVAL": rule["interval"] if rule["interval"] != 1 else None,
        "BYMONTH": ",".join(map(str, rule["bymonth"])),
        "BYMONTHDAY": ",".join(map(str, rule["bymonthday"])),
        "BYDAY": ",".join(f"{position or ''}{DAYS[weekday]}" for position, weekday in rule["byday"]),
        "BYSETPOS": ",".join(map(str, rule["bysetpos"])),
        "WKST": DAYS[rule["wkst"]] if rule["wkst"] else None,
        "COUNT": rule["count"],
        "UNTIL": str(rule["until"]).replace("-", "") if rule["until"] else None,
    }
    return ";".join(f"{name}={value}" for name, value in parts.items() if value)


def _at_position(days, position):
    """[the second day] for 2, [the last day] for -1, and [] when there are not so many."""
    if abs(position) > len(days):
        return []
    return [days[position - 1 if position > 0 else position]]


def _each_weekday(weekday, first, last):
    day = first + timedelta(days=(weekday - first.weekday()) % 7)
    weeks = (last - day).days // 7
    return [day + timedelta(weeks=week) for week in range(weeks + 1)]


def _weekdays(rule, first, last):
    """The days that BYDAY names in a month or in a year."""
    named = set()
    for position, weekday in rule["byday"]:
        days = _each_weekday(weekday, first, last)
        named.update(_at_position(days, position) if position else days)
    return sorted(named)


def _month_days(rule, year, month):
    """The days that BYMONTHDAY names. -1 is the last day of the month."""
    last = calendar.monthrange(year, month)[1]
    numbers = {number if number > 0 else last + 1 + number for number in rule["bymonthday"]}
    return [date(year, month, number) for number in sorted(numbers) if 1 <= number <= last]


def _days_in_month(rule, year, month):
    if not rule["byday"]:
        return _month_days(rule, year, month)
    last = calendar.monthrange(year, month)[1]
    days = _weekdays(rule, date(year, month, 1), date(year, month, last))
    if rule["bymonthday"]:
        allowed = _month_days(rule, year, month)
        return [day for day in days if day in allowed]
    return days


def _with_a_day(rule, first):
    """A rule that names no day comes on the day of the month of the first one."""
    if rule["byday"] or rule["bymonthday"]:
        return rule
    return {**rule, "bymonthday": [first.day]}


def _whole_steps(distance, step):
    return max(0, distance // step) * step


def _daily(rule, first, skip_to):
    step = rule["interval"]
    weekdays = {weekday for _, weekday in rule["byday"]}
    day = first + timedelta(days=_whole_steps((skip_to - first).days, step))
    while day < END:
        is_named = (
            (not rule["bymonth"] or day.month in rule["bymonth"])
            and (not weekdays or day.weekday() in weekdays)
            and (not rule["bymonthday"] or day in _month_days(rule, day.year, day.month))
        )
        yield [day] if is_named else []
        day += timedelta(days=step)


def _weekly(rule, first, skip_to):
    step = rule["interval"]
    months = rule["bymonth"] or range(1, 13)
    weekdays = {weekday for _, weekday in rule["byday"]} or {first.weekday()}
    days_after_start = sorted((weekday - rule["wkst"]) % 7 for weekday in weekdays)
    week = clock.monday(first, rule["wkst"])
    week += timedelta(weeks=_whole_steps((skip_to - week).days // 7, step))
    while week < END:
        days = [week + timedelta(days=number) for number in days_after_start]
        yield [day for day in days if day.month in months]
        week += timedelta(weeks=step)


def _monthly(rule, first, skip_to):
    step = rule["interval"]
    months = rule["bymonth"] or range(1, 13)
    rule = _with_a_day(rule, first)
    number = clock.month_number(first)
    number += _whole_steps(clock.month_number(skip_to) - number, step)
    while number < clock.month_number(END):
        year, months_before = divmod(number, 12)
        month = months_before + 1
        yield _days_in_month(rule, year, month) if month in months else []
        number += step


def _yearly(rule, first, skip_to):
    step = rule["interval"]
    # Without a month, BYDAY counts in the year: 20MO is the 20th Monday of the year.
    counts_in_year = rule["byday"] and not rule["bymonth"] and not rule["bymonthday"]
    months_without_choice = range(1, 13) if rule["bymonthday"] else [first.month]
    months = sorted(set(rule["bymonth"])) or months_without_choice
    rule = _with_a_day(rule, first)
    year = first.year + _whole_steps(skip_to.year - first.year, step)
    while year < END.year:
        if counts_in_year:
            yield _weekdays(rule, date(year, 1, 1), date(year, 12, 31))
        else:
            yield [day for month in months for day in _days_in_month(rule, year, month)]
        year += step


PERIODS = {"DAILY": _daily, "WEEKLY": _weekly, "MONTHLY": _monthly, "YEARLY": _yearly}


def _periods(rule, first, skip_to):
    """The days that the rule names, one list for each period (day, week, month or year)."""
    for days in PERIODS[rule["freq"]](rule, first, skip_to):
        if rule["bysetpos"]:
            days = sorted({day for position in rule["bysetpos"] for day in _at_position(days, position)})
        yield days


def dates(text, first, start, end):
    """The days of the repeat from `start` to the day before `end`. `first` is the first day of the item."""
    rule = read(text) if isinstance(text, str) else text
    found = [first] if start <= first < end else []
    stop = min(end, rule["until"] + timedelta(days=1)) if rule["until"] else end
    skip_to = first if rule["count"] else max(first, start)
    count = 1
    for number, days in enumerate(_periods(rule, first, skip_to)):
        if number > MOST_PERIODS:
            break
        for day in days:
            if day <= first:
                continue
            count += 1
            is_after_the_last = rule["count"] and count > rule["count"]
            if day >= stop or is_after_the_last:
                return found
            if day >= start:
                found.append(day)
        never_comes = number > MOST_EMPTY_PERIODS and not days and not found  # for example 30 February
        if never_comes:
            break
    return found


def next_after(text, first, day):
    """The first day of the repeat after `day`, or None."""
    for years in (1, 5, 30):
        found = dates(text, first, day + timedelta(days=1), day + timedelta(days=366 * years))
        if found:
            return found[0]
    return None


def split(text, first, day):
    """Cut a repeat before `day`: the rule of the old part, and the rule of the new part that starts at `day`."""
    rule = read(text)
    before = {**rule, "count": None, "until": day - timedelta(days=1)}
    after = dict(rule)
    if rule["count"]:
        used = len(dates(rule, first, first, day))
        after["count"] = max(1, rule["count"] - used)
    return write(before), write(after)


def shift(text, by):
    """The rule when all days move by `by` days. A weekly rule keeps its pattern: Monday and Wednesday become
    Tuesday and Thursday. Another rule with named days cannot move, so the answer is None."""
    rule = read(text)
    if not by:
        return write(rule)
    if rule["until"]:
        rule["until"] += timedelta(days=by)
    if rule["freq"] == "WEEKLY":
        rule["byday"] = [(0, weekday) for weekday in sorted((weekday + by) % 7 for _, weekday in rule["byday"])]
        return write(rule)
    names_days = rule["byday"] or rule["bymonthday"] or rule["bysetpos"]
    return None if names_days else write(rule)

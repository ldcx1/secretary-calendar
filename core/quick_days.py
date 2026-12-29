"""The words for a day and for a repeat: "tomorrow", "28 December", "next Friday", "every 2 weeks"."""

import re
from datetime import date, timedelta

from . import repeat
from .quick_line import WORD_BEGINS, whole_words


def _numbers(names, first):
    """{"monday": 0, "mon": 0, "tuesday": 1, ...}"""
    return {name: number for number, same in enumerate(names, first) for name in same.split()}


WEEKDAYS = _numbers(
    [
        "monday mon",
        "tuesday tue tues",
        "wednesday wed",
        "thursday thu thur thurs",
        "friday fri",
        "saturday sat",
        "sunday sun",
    ],
    first=0,
)
MONTHS = _numbers(
    [
        "january jan",
        "february feb",
        "march mar",
        "april apr",
        "may",
        "june jun",
        "july jul",
        "august aug",
        "september sep sept",
        "october oct",
        "november nov",
        "december dec",
    ],
    first=1,
)
SATURDAY = 5
# The first name that fits wins, so "tuesday" stands before "tue".
WEEKDAY = "|".join(sorted(WEEKDAYS, key=len, reverse=True))
MONTH = "|".join(sorted(MONTHS, key=len, reverse=True))

SOME_WEEKDAYS = rf"(?:{WEEKDAY})(?:(?:\s*,\s*|\s+and\s+|\s*&\s*|\s+)(?:{WEEKDAY}))*"
REPEAT = whole_words(
    rf"every\s+(?P<every_other>other\s+)?(?P<weekdays>{SOME_WEEKDAYS})"
    r"|every\s+(?P<workday>weekday)"
    r"|(?:every\s+(?:(?P<number>\d{1,3}|other)\s+)?(?P<unit>day|week|month|year)s?"
    r"|(?P<adverb>daily|weekly|monthly|yearly))"
    r"(?:(?:(?<=month)|(?<=months)|(?<=monthly))\s+on\s+the\s+(?P<day>\d{1,2})(?:st|nd|rd|th)?)?"
)
FREQUENCY = {"day": "DAILY", "week": "WEEKLY", "month": "MONTHLY", "year": "YEARLY"}

SOME_TIME_AHEAD = whole_words(r"in\s+(?P<number>\d{1,3})\s*(?P<unit>minutes?|mins?|hours?|h|days?|weeks?|months?)")
NEAR_DAY = whole_words(r"(?:this\s+)?(?P<name>today|tonight|tomorrow|tmr|tom|day after tomorrow|next week|weekend)")
DAYS_AHEAD = {"today": 0, "tonight": 0, "tomorrow": 1, "tmr": 1, "tom": 1, "day after tomorrow": 2}
NAMED_WEEKDAY = whole_words(rf"(?:on\s+|this\s+)?(?P<next>next\s+)?(?P<name>{WEEKDAY})")


def _date_in_numbers(pattern):
    pattern = pattern.replace("DD", r"(?P<day>[0-3]?\d)").replace("MM", r"(?P<month>[01]?\d)")
    return re.compile(rf"{WORD_BEGINS}{pattern}(?=\s|$)", re.IGNORECASE)


DATES = (
    whole_words(r"(?P<year>\d{4})-(?P<month>\d{2})-(?P<day>\d{2})"),
    whole_words(
        rf"(?:on\s+)?(?P<day>\d{{1,2}})(?:st|nd|rd|th)?\s+(?:of\s+)?(?P<month>{MONTH})\.?(?:\s+(?P<year>20\d\d))?"
    ),
    whole_words(rf"(?:on\s+)?(?P<month>{MONTH})\.?\s+(?P<day>\d{{1,2}})(?:st|nd|rd|th)?(?:,?\s+(?P<year>20\d\d))?"),
    # 28.12.2026, 28/12, "on 28.12" and 28.12. are dates. 12.5 is not: it can be a number.
    _date_in_numbers(r"(?:on\s+)?DD(?P<mark>[./])MM(?P=mark)(?P<year>20\d\d)"),
    _date_in_numbers(r"(?:on\s+)?DD/MM"),
    _date_in_numbers(r"on\s+DD\.MM\.?"),
    _date_in_numbers(r"DD\.MM\."),
)


def take_repeat(line, today):
    """(rule, first day). The day is None when the words do not name one, and both are None when nothing repeats."""
    return line.take("repeat", REPEAT, lambda found: _repeat(found, today)) or (None, None)


def _repeat(found, today):
    if found["weekdays"]:
        names = re.findall(WEEKDAY, found["weekdays"], re.IGNORECASE)
        numbers = sorted({WEEKDAYS[name.lower()] for name in names})
        interval = ";INTERVAL=2" if found["every_other"] else ""
        by_day = ",".join(repeat.DAYS[number] for number in numbers)
        return f"FREQ=WEEKLY{interval};BYDAY={by_day}", min(_coming(number, today) for number in numbers)
    if found["workday"]:
        return "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", min(_coming(number, today) for number in range(5))
    first_day = _next_day_with_number(int(found["day"]), today) if found["day"] else None
    if found["day"] and not first_day:
        return None
    if found["adverb"]:
        return f"FREQ={found['adverb'].upper()}", first_day
    number = found["number"] or "1"
    interval = 2 if number.lower() == "other" else int(number)
    if interval == 0:
        return None
    rule = f"FREQ={FREQUENCY[found['unit'].lower()]}"
    return (rule if interval == 1 else f"{rule};INTERVAL={interval}"), first_day


def _next_day_with_number(number, today):
    """The 31st is in one of two months, and the 32nd never comes."""
    days = (today + timedelta(days=ahead) for ahead in range(62))
    return next((day for day in days if day.day == number), None)


def take_day(line, now):
    """(day, minute). Only "in 20 minutes" gives a minute too. Both are None when no day is there."""
    ahead = take_time_ahead(line, now)
    if ahead:
        return ahead
    for pattern in DATES:
        day = line.take("day", pattern, lambda found: _date(found, now.date()))
        if day:
            return day, None
    return take_near_day(line, now.date()), None


def take_time_ahead(line, now):
    return line.take("day", SOME_TIME_AHEAD, lambda found: _some_time_ahead(found, now))


def take_near_day(line, today):
    return line.take("day", NEAR_DAY, lambda found: _near_day(found, today))


def take_weekday(line, today):
    return line.take("day", NAMED_WEEKDAY, lambda found: _weekday(found, today))


def _some_time_ahead(found, now):
    number = int(found["number"])
    unit = found["unit"].lower()
    if unit.startswith("month"):
        return _months_ahead(number, now.date()), None
    if unit.startswith("week"):
        return now.date() + timedelta(weeks=number), None
    if unit.startswith("day"):
        return now.date() + timedelta(days=number), None
    moment = now + (timedelta(hours=number) if unit.startswith("h") else timedelta(minutes=number))
    return moment.date(), moment.hour * 60 + moment.minute


def _months_ahead(number, today):
    month = today.month - 1 + number
    year = today.year + month // 12
    return _valid_date(year, month % 12 + 1, today.day) or date(year, month % 12 + 1, 28)


def _date(found, today):
    """Without a year it is the next such day. The look ahead of five years finds each 29 February."""
    words = found.groupdict()
    day = int(words["day"])
    month = MONTHS.get(words["month"].lower()) or int(words["month"])
    if words.get("year"):
        return _valid_date(int(words["year"]), month, day)
    dates = [_valid_date(year, month, day) for year in range(today.year, today.year + 5)]
    return next((date for date in dates if date and date >= today), None)


def _valid_date(year, month, day):
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _near_day(found, today):
    name = found["name"].lower()
    if name == "next week":
        return today + timedelta(days=7 - today.weekday())
    if name == "weekend":
        return _coming(SATURDAY, today)
    return today + timedelta(days=DAYS_AHEAD[name])


def _weekday(found, today):
    day = _coming(WEEKDAYS[found["name"].lower()], today)
    return day + timedelta(days=7) if found["next"] and day == today else day


def _coming(weekday, today):
    """The next day with this name. It can be today."""
    return today + timedelta(days=(weekday - today.weekday()) % 7)

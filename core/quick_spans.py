"""The words for some days: "3 to 17 January", "next week", "mon to fri for 3 weeks", "every Monday".

A day without a year is the one that is not over. A time that began some days ago is this one, and not the one in a
year: on 29 December "28 December to 8 January" began yesterday."""

import re
from dataclasses import dataclass
from datetime import date, timedelta

from .clock import monday
from .quick_days import MONTH, MONTHS, WEEKDAY, WEEKDAYS, take_near_day, take_time_ahead
from .quick_line import whole_words

A_WEEK = timedelta(days=7)
LONGEST = timedelta(days=365)
JUST_OVER = timedelta(days=60)
SATURDAY, SUNDAY = 5, 6

TO = r"\s*(?:-|–|to|until|till|through|thru)\s*"
DAY = r"\d{1,2}(?:st|nd|rd|th)?"
YEAR = r"20\d\d"
IN_LETTERS = rf"{DAY}\s+(?:of\s+)?(?:{MONTH})\.?(?:,?\s+{YEAR})?|(?:{MONTH})\.?\s+{DAY}(?:,?\s+{YEAR})?"
SOON = rf"today|tomorrow|(?:(?:this|next)\s+)?(?:{WEEKDAY})"
ISO = r"\d{4}-\d{2}-\d{2}"
A_DAY = rf"(?:{ISO}|{IN_LETTERS}|\d{{1,2}}[./]\d{{1,2}}(?:[./]{YEAR}|\.)?|{SOON})"
# Alone, 9.10 can be an hour too, and 9.10. is a day.
ONE_DAY = rf"(?:{ISO}|{IN_LETTERS}|\d{{1,2}}[./]\d{{1,2}}[./]{YEAR}|\d{{1,2}}/\d{{1,2}}|\d{{1,2}}\.\d{{1,2}}\.|{SOON})"

FROM_DAY_TO_DAY = whole_words(rf"(?:from\s+)?({A_DAY})(?:{TO}|\s+)({A_DAY})")
DAYS_OF_ONE_MONTH = whole_words(rf"(?:from\s+)?({DAY}){TO}({DAY})\s+(?:of\s+)?({MONTH})\.?(?:,?\s+({YEAR}))?")
MONTH_THEN_DAYS = whole_words(rf"(?:from\s+)?({MONTH})\.?\s+({DAY}){TO}({DAY})(?:,?\s+({YEAR}))?")
SOME_MONTHS = whole_words(rf"(?:from\s+)?({MONTH}){TO}({MONTH})(?:\s+({YEAR}))?")
WHOLE_MONTH = whole_words(rf"(?:all\s+of\s+|all\s+|in\s+)?({MONTH})(?:\s+({YEAR}))?(?!\s+\d)")
FROM_MONTH = whole_words(rf"from\s+({MONTH})(?:\s+({YEAR}))?(?!\s+\d)")
WHOLE_WEEK = whole_words(r"(this|next)\s+week")
WEEKEND = whole_words(r"(?:(this|the|next)\s+)?weekend")
UNTIL_DAY = whole_words(rf"(?:until|till|to|-|–)\s*({ONE_DAY})")
FROM_DAY = whole_words(rf"from\s+({ONE_DAY})")
ON_DAY = whole_words(rf"(?:on\s+)?({ONE_DAY})")
NUMBER_BEFORE = re.compile(r"\d(?:st|nd|rd|th)?\s+(?:of\s+)?$", re.IGNORECASE)
UNTIL_BEFORE = re.compile(r"(?:until|till|to)\s+$", re.IGNORECASE)
UNTIL_WHEN = "Until when? For example: from 3 to 17 January"

NUMBERS = {"a": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "eight": 8}
SOME_TIME = whole_words(rf"(?:for\s+)?(?:the\s+)?(?:next\s+)?(\d{{1,3}}|{'|'.join(NUMBERS)})\s+(day|week|month)s?")
ALWAYS = whole_words(r"from\s+now\s+on|always")
EVERY_DAY = whole_words(r"(?:every|each)\s+day|daily")
EVERY_WEEKEND = whole_words(r"(?:every|each)\s+weekend|(?:on\s+)?weekends")
WORKDAYS = whole_words(r"(?:on\s+|every\s+|each\s+)?(?:weekdays?|workdays?|working\s+days?)")
SOME_NAMES = rf"(?:{WEEKDAY})s?(?:(?:\s*,\s*|\s+and\s+|\s*&\s*)(?:{WEEKDAY})s?)*"
EVERY = whole_words(rf"(?:every|each)\s+({SOME_NAMES})")
NAMES_WITH_S = whole_words(rf"(?:on\s+)?((?:{WEEKDAY})s(?:(?:\s*,\s*|\s+and\s+|\s*&\s*)(?:{WEEKDAY})s)*)")
NAMES = whole_words(rf"(?:on\s+)?((?:{WEEKDAY})(?:(?:\s*,\s*|\s+and\s+|\s*&\s*)(?:{WEEKDAY}))+)")
WEEKDAYS_IN_A_ROW = whole_words(rf"(?:from\s+)?(?:(every|each|this|next)\s+)?({WEEKDAY}){TO}({WEEKDAY})")


@dataclass
class Span:
    """What the words say about the days. `question`: what they leave open."""

    first: date | None = None
    last: date | None = None
    weekdays: list | None = None
    always: bool = False
    question: str | None = None


def take_span(line, now):
    today = now.date()
    is_always = bool(line.take("always", ALWAYS, lambda _: True))
    weekdays, is_each_week = _take_rhythm(line)
    row = None if weekdays else line.take("weekdays", WEEKDAYS_IN_A_ROW, lambda found: found.groups())
    first, last, question = _take_days(line, now)
    length = None if last else line.take("length", SOME_TIME, _length)
    if length and question == "month":
        return Span(question="From which day? For example: from 2 August for 3 weeks")
    if row:
        is_only_once = not (first or length or is_always or (row[0] or "").lower() in ("every", "each"))
        if is_only_once:
            return _days_in_a_row(row, today)
        weekdays, is_each_week = _numbers_in_a_row(row), True
    if length:
        last = _after(first or today, *length) - timedelta(days=1)
    is_always = is_always or (is_each_week and not last)
    if weekdays:
        first = first or today
        return _on_weekdays(first, last or first + timedelta(days=6), weekdays, is_always)
    if first and question and not length and not is_always:
        return Span(first, question=question)
    first = first or (today if length or is_always else None)
    return Span(first, None if is_always else last or first, always=is_always)


def _on_weekdays(first, last, weekdays, is_always):
    """From the first of these days of the week to the last one."""
    first = next(day for day in _days_from(first) if day.weekday() in weekdays)
    if is_always:
        return Span(first, weekdays=weekdays, always=True)
    last = next(day for day in _days_back_from(last) if day.weekday() in weekdays)
    return Span(first, last, weekdays) if first <= last else Span(question="None of these days is in it")


def _take_rhythm(line):
    """(the days of the week, is it each week?) for "every Monday", "on weekdays" and "Fridays". "Monday and Tuesday"
    are only the next ones."""
    readers = (
        (EVERY_DAY, lambda _: list(range(7))),
        (EVERY_WEEKEND, lambda _: [SATURDAY, SUNDAY]),
        (WORKDAYS, lambda _: list(range(SATURDAY))),
        (EVERY, _named),
        (NAMES_WITH_S, _named),
    )
    for pattern, days_of in readers:
        found = line.take("weekdays", pattern, days_of)
        if found:
            return found, True
    return line.take("weekdays", NAMES, _named), False


def _named(found):
    return sorted({WEEKDAYS[name.lower()] for name in re.findall(WEEKDAY, found[1], re.IGNORECASE)})


def _numbers_in_a_row(row):
    first, last = (WEEKDAYS[name.lower()] for name in row[1:])
    return sorted((first + more) % 7 for more in range((last - first) % 7 + 1))


def _days_in_a_row(row, today):
    """ "Monday to Wednesday" without a word like "every" is one time from the next Monday on."""
    first, last = (WEEKDAYS[name.lower()] for name in row[1:])
    begin = _coming(first, today)
    if begin == today and (row[0] or "").lower() == "next":
        begin += A_WEEK
    return Span(begin, begin + timedelta(days=(last - first) % 7))


def _take_days(line, now):
    """(first, last, question), and None for what is not there. The question of a whole month is only "month": it counts
    when a length stands beside it."""
    today = now.date()
    readers = (
        (FROM_DAY_TO_DAY, lambda found: _between(found[1], found[2], today)),
        (DAYS_OF_ONE_MONTH, lambda found: _in_one_month(found[1], found[2], found[3], found[4], today)),
        (MONTH_THEN_DAYS, lambda found: _after_the_month(found, today)),
        (WHOLE_WEEK, lambda found: _whole_week(found, today)),
        (WEEKEND, lambda found: _weekend(found, today)),
        (UNTIL_DAY, lambda found: _until(found[1], today)),
    )
    for pattern, days_of in readers:
        found = line.take("days", pattern, days_of)
        if found:
            return *found, None
    begin = line.take("days", FROM_DAY, lambda found: _one_day(found[1], today))
    if begin:
        return begin, None, UNTIL_WHEN
    day = line.take("days", ON_DAY, lambda found: _one_day(found[1], today)) or take_near_day(line, today)
    ahead = None if day else take_time_ahead(line, now)
    if day or ahead:
        return day or ahead[0], None, None
    for pattern in (SOME_MONTHS, FROM_MONTH, WHOLE_MONTH):
        found = line.take("days", pattern, lambda found: _whole_months(found, today))
        if found and SOME_TIME.search(line.text):
            return None, None, "month"
        if found:
            return (found[0], None, UNTIL_WHEN) if pattern is FROM_MONTH else (*found, None)
    return None, None, None


def _candidates(text, today):
    """The days that these words can mean: with a year one day, and without it one in each of the next years."""
    text = text.lower()
    if re.fullmatch(ISO, text):
        year, month, day = map(int, text.split("-"))
        return _possible([year], month, day)
    if text in ("today", "tomorrow"):
        return [today + timedelta(days=text == "tomorrow")]
    *_, last_word = text.split()
    if last_word in WEEKDAYS:
        day = _coming(WEEKDAYS[last_word], today)
        is_a_week_later = text.startswith("next") and day == today
        return [day + A_WEEK] if is_a_week_later else [day, day + A_WEEK]
    numbers = [int(number) for number in re.findall(r"\d+", text)]
    name = re.search(rf"\b({MONTH})\b", text)
    day, month, *year = [numbers[0], MONTHS[name[1]], *numbers[1:]] if name else numbers
    return _possible(year or range(today.year - 1, today.year + 5), month, day)


def _possible(years, month, day):
    found = []
    for year in years:
        try:
            found.append(date(year, month, day))
        except ValueError:
            continue
    return found


def _between(first, last, today):
    """The days that are not over, and of these the ones that begin nearest to today. With a year they can be over."""
    has_year = any(re.search(rf"{YEAR}", text) for text in (first, last))
    ends = _candidates(last, today)
    pairs = []
    for begin in _candidates(first, today):
        end = min((day for day in ends if day >= begin), default=None)
        if end and end - begin <= LONGEST and (has_year or end >= today):
            pairs.append((begin, end))
    return min(pairs, key=lambda pair: abs(pair[0] - today), default=None)


def _in_one_month(first, last, month, year, today):
    is_in_order = int(re.match(r"\d+", first)[0]) <= int(re.match(r"\d+", last)[0])
    return _between(f"{first} {month} {year or ''}", f"{last} {month} {year or ''}", today) if is_in_order else None


def _after_the_month(found, today):
    if NUMBER_BEFORE.search(found.string[: found.start()]):  # "4 January 11 to 19" is a day and its hours
        return None
    return _in_one_month(found[2], found[3], found[1], found[4], today)


def _one_day(text, today):
    """A day that is just over is a slip, and nobody means the same day in a year."""
    days = _candidates(text, today)
    is_just_over = any(timedelta() < today - day < JUST_OVER for day in days)
    return days[0] if len(days) == 1 else None if is_just_over else next((day for day in days if day >= today), None)


def _until(text, today):
    end = next((day for day in _candidates(text, today) if day >= today), None)
    return (today, end) if end else None


def _whole_months(found, today):
    """The month that runs begins today. "31 February" is not a month, and "until April" does not say the day."""
    before = found.string[: found.start()]
    is_a_part = NUMBER_BEFORE.search(before) or UNTIL_BEFORE.search(before)
    if is_a_part and re.match(MONTH, found[0], re.IGNORECASE):
        return None
    *names, year = found.groups()
    first, last = MONTHS[names[0].lower()], MONTHS[names[-1].lower()]
    begin_year = int(year) if year else today.year + (last < today.month)
    begin = date(begin_year, first, 1)
    after = _after(date(begin_year + (last < first), last, 1), 1, "month")
    return max(begin, today) if not year else begin, after - timedelta(days=1)


def _whole_week(found, today):
    first = monday(today) + A_WEEK * (found[1].lower() == "next")
    return max(first, today), first + timedelta(days=6)


def _weekend(found, today):
    saturday = monday(today) + timedelta(days=SATURDAY)
    if (found[1] or "").lower() == "next":
        saturday += A_WEEK
    return max(saturday, today), saturday + timedelta(days=1)


def _length(found):
    number = NUMBERS.get(found[1].lower()) or int(found[1])
    return (number, found[2].lower()) if number else None


def _after(first, number, unit):
    """The day after so many days, weeks or months."""
    if unit != "month":
        return first + number * (A_WEEK if unit == "week" else timedelta(days=1))
    months = first.month - 1 + number
    year, month = first.year + months // 12, months % 12 + 1
    return next(iter(_possible([year], month, first.day) or _possible([year], month, 28)))


def _coming(weekday, today):
    return today + timedelta(days=(weekday - today.weekday()) % 7)


def _days_from(day):
    return (day + timedelta(days=ahead) for ahead in range(7))


def _days_back_from(day):
    return (day - timedelta(days=back) for back in range(7))

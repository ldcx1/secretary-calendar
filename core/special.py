"""Special days: a birthday, an anniversary, a payday, a countdown. They have a day, but no hour of your time.

An item of the kind "special" keeps in its field `special` an `icon` and what finds its days:
  birthday, anniversary   {month, day, year or None, leap: before | after}
                          leap: 29 February is 28 February or 1 March in other years
  payday                  {day: 1 to 31 or "last", weekend: stay | before | after}
                          "last" is the last day from Monday to Friday
  countdown               {after: true | false}
                          its day (and hour) is the start of the item. after: it goes on as "12 days ago"
The note of the item holds the details about a person: likes, sizes, gifts of last years.

The year of birth and the note never leave the calendar: the feed, the copies outside and the reminders do not
have them."""

import calendar as months
import unicodedata
from datetime import date, timedelta

from . import clock
from .clock import MINUTES_OF_A_DAY, Wrong

TYPES = {
    "birthday": ("🎂", "pink"),
    "anniversary": ("🎉", "violet"),
    "payday": ("💰", "green"),
    "countdown": ("⏳", "cyan"),
}
FIELDS = {
    "birthday": {"month", "day", "year", "leap"},
    "anniversary": {"month", "day", "year", "leap"},
    "payday": {"day", "weekend"},
    "countdown": {"after"},
}

# A reminder is a number of minutes before the day begins. A minus is after midnight. All of these come at 09:00.
NINE = 9 * 60
WEEK_BEFORE = 7 * MINUTES_OF_A_DAY - NINE
DAY_BEFORE = MINUTES_OF_A_DAY - NINE
ON_THE_DAY = -NINE
REMIND = {
    "birthday": [WEEK_BEFORE, DAY_BEFORE, ON_THE_DAY],
    "anniversary": [WEEK_BEFORE, DAY_BEFORE, ON_THE_DAY],
    "payday": [],
    "countdown": [DAY_BEFORE],
}

FRIDAY = 4
LEAP_YEAR = 2000
PICTURE = "So"  # the category of an emoji in Unicode
PARTS_OF_AN_ICON = (PICTURE, "Sk", "Mn", "Me", "Sm")
JOINERS = "\u200d\ufe0f"  # they make one picture of two


def icon(text, usual):
    """One emoji, or the one of the type. Letters are not an icon."""
    text = "".join(str(text or "").split())
    categories = {unicodedata.category(character) for character in text if character not in JOINERS}
    is_icon = len(text) <= 10 and PICTURE in categories and categories.issubset(PARTS_OF_AN_ICON)
    return text if is_icon else usual


def _whole_number(value, low, high, name):
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise Wrong(f"{name} must be a number from {low} to {high}")
    return value


def clean(value, old, start):
    """Check the field `special`. A month or a day that is missing comes from the start of the item."""
    if not isinstance(value, dict):
        raise Wrong("special must have a type: " + ", ".join(TYPES))
    keeps_type = old and value.get("type", old["type"]) == old["type"]
    given = {**old, **value} if keeps_type else value
    kind = given.get("type")
    if kind not in TYPES:
        raise Wrong("the type of a special day must be one of: " + ", ".join(TYPES))
    known = {"type", "icon"} | FIELDS[kind]
    if set(given) - known:
        raise Wrong(f"a {kind} knows only: {', '.join(sorted(known))}")
    usual_icon, _ = TYPES[kind]
    special = {"type": kind, "icon": icon(given.get("icon"), usual_icon)}
    if kind == "countdown":
        return {**special, "after": bool(given.get("after"))}
    start_day = clock.to_day(str(start)[:10]) if start else None
    if kind == "payday":
        return {**special, **_clean_payday(given, start_day)}
    return {**special, **_clean_day_of_the_year(given, start_day)}


def _clean_payday(given, start_day):
    day = given.get("day") or (start_day and start_day.day)
    if day != "last":
        _whole_number(day, 1, 31, "the day of the month")
    weekend = given.get("weekend") or "stay"
    if weekend not in ("stay", "before", "after"):
        raise Wrong("weekend must be stay, before or after")
    return {"day": day, "weekend": weekend}


def _clean_day_of_the_year(given, start_day):
    month = given.get("month") or (start_day and start_day.month)
    day = given.get("day") or (start_day and start_day.day)
    year = given.get("year") or None
    leap = given.get("leap") or "before"
    _whole_number(month, 1, 12, "the month")
    if year is not None:
        _whole_number(year, 1800, 2199, "the year")
    _whole_number(day, 1, _last_of_month(year or LEAP_YEAR, month).day, "the day of the month")
    if leap not in ("before", "after"):
        raise Wrong("leap must be before (28 February) or after (1 March)")
    return {"month": month, "day": day, "year": year, "leap": leap}


def _last_of_month(year, month):
    return date(year, month, months.monthrange(year, month)[1])


def first_day(special, today):
    """The start that is stored for a type without a start of its own."""
    if special["type"] == "payday":
        return today.replace(day=1)
    return date(special["year"] or LEAP_YEAR, special["month"], special["day"])


def _day_in_year(special, year):
    is_missing = special["month"] == 2 and special["day"] == 29 and not months.isleap(year)
    if not is_missing:
        return date(year, special["month"], special["day"])
    return date(year, 2, 28) if special["leap"] == "before" else date(year, 3, 1)


def _payday_in(special, year, month):
    last = _last_of_month(year, month)
    if special["day"] == "last":
        days_after_friday = max(0, last.weekday() - FRIDAY)
        return last - timedelta(days=days_after_friday)
    day = date(year, month, min(special["day"], last.day))
    if day.weekday() <= FRIDAY or special["weekend"] == "stay":
        return day
    friday = day - timedelta(days=day.weekday() - FRIDAY)
    return friday if special["weekend"] == "before" else friday + timedelta(days=3)


def _paydays(special, first, start, end):
    """One month more at each side: a weekend can move the day into another month."""
    first_month = max(clock.month_number(start) - 1, clock.month_number(first))
    last_month = clock.month_number(end) + 1
    found = []
    for number in range(first_month, last_month + 1):
        year, months_before = divmod(number, 12)
        found.append(_payday_in(special, year, months_before + 1))
    return found


def days(row, start, end):
    """The days of an item from start to the day before end."""
    special = row["special"]
    first = clock.to_day(row["start"][:10])
    if special["type"] == "countdown":
        found = [first]
    elif special["type"] == "payday":
        found = _paydays(special, first, start, end)
    else:
        first_year = max(start.year, special["year"] or 0)
        found = [_day_in_year(special, year) for year in range(first_year, end.year + 1)]
    return [day for day in found if start <= day < end]


def coming(row, today):
    """The next day (today counts). A countdown that is over gives its day only when it goes on after it, else None."""
    first = clock.to_day(row["start"][:10])
    if row["special"]["type"] == "countdown":
        return first if first >= today or row["special"]["after"] else None
    begin = max(today, first)
    in_a_year = days(row, begin, begin + timedelta(days=367))
    return in_a_year[0] if in_a_year else None


def years(special, day):
    """The number for "turns 30" and "5 years", or None: no year is known, or this is the first day of all."""
    if not special.get("year"):
        return None
    return day.year - special["year"] or None


def shown(row, day):
    """What the page needs to draw a special day on this day."""
    special = row["special"]
    return {
        "type": special["type"],
        "icon": special["icon"],
        "years": years(special, day),
        "after": bool(special.get("after")),
        "at": row["start"][11:16] or None,
    }


def words(row):
    """When it is, in a few words, for a proposal and for an agent."""
    special = row["special"]
    if special["type"] == "countdown":
        day, _, hour = row["start"].partition("T")
        return f"{clock.to_day(day):%A %d %B %Y}" + (f", {hour}" if hour else "")
    if special["type"] == "payday":
        return _payday_words(special)
    since = f", since {special['year']}" if special["year"] else ""
    is_leap_day = (special["month"], special["day"]) == (2, 29)
    in_other_years = {"before": " (28 February in other years)", "after": " (1 March in other years)"}[special["leap"]]
    day = f"{date(LEAP_YEAR, special['month'], special['day']):%d %B}{in_other_years if is_leap_day else ''}"
    return f"each year on {day}{since}"


def words_with_type(row):
    """The same with the icon and the type, to see a change of them."""
    special = row["special"]
    goes_on = ". It goes on after its day" if special.get("after") else ""
    return f"{special['icon']} {special['type'].capitalize()}, {words(row)}{goes_on}"


def _payday_words(special):
    if special["day"] == "last":
        return "the last working day of each month"
    on_a_weekend = {
        "stay": "",
        "before": ", on a weekend the day before",
        "after": ", on a weekend the day after",
    }
    return f"day {special['day']} of each month{on_a_weekend[special['weekend']]}"

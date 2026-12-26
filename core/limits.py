"""How much fits into the calendar: its years, the longest entry, and how many entries stand on the same days.

Each way in asks here: the form, the API, a file, a layer, the copy in Google, a program and an agent. The views ask
too. So a row that does not fit, and is in the data all the same, is left out there, and all others stay."""

from datetime import timedelta
from itertools import accumulate

from . import clock, repeat
from .clock import Wrong

FIRST_YEAR = 1601
LAST_YEAR = repeat.END.year - 1
LONGEST_DAYS = timedelta(days=730)
LONGEST_HOURS = timedelta(days=60)
MOST_AT_ONCE = 31  # one entry that lasts for weeks and comes each day lies on itself
MOST_FROM_OUTSIDE = 5000  # blocks: of an imported file in one week, and of a layer in one view
MOST_IN_A_VIEW = 20_000
A_WEEK = timedelta(days=7)


def check(entry):
    """Stop with Wrong when an entry does not fit: {start, end, rrule}. One without a day always fits."""
    if not entry.get("start"):
        return
    has_hours = not clock.is_day(entry["start"])
    read = clock.to_wall if has_hours else clock.to_day
    start, end = read(entry["start"]), read(entry["end"])
    longest = LONGEST_HOURS if has_hours else LONGEST_DAYS
    if not FIRST_YEAR <= start.year <= LAST_YEAR:
        raise Wrong(f"the calendar goes from the year {FIRST_YEAR} to {LAST_YEAR}")
    if end <= start:
        raise Wrong("the end is before the start")
    if end - start > longest:
        raise Wrong(f"it is longer than {longest.days} days")
    is_over_on_its_day = end - start <= timedelta(days=1)
    if entry.get("rrule") and not is_over_on_its_day:
        first = clock.to_day(entry["start"][:10])
        if len(repeat.dates(entry["rrule"], first, first, first + (end - start))) > MOST_AT_ONCE:
            raise Wrong(f"it is so long that it repeats more than {MOST_AT_ONCE} times before it ends")


def fits(entry):
    try:
        check(entry)
    except (Wrong, TypeError):
        return False
    return True


def most_in_a_week(entries):
    """How many blocks stand in the fullest week. A repeat counts with its first week, until its last day."""
    changes = {}
    for entry in entries:
        if not entry.get("start"):
            continue
        first = clock.to_day(entry["start"][:10])
        blocks, last = _first_week_and_last_day(entry["rrule"], first) if entry.get("rrule") else (1, first)
        changes[first] = changes.get(first, 0) + blocks
        changes[last + A_WEEK] = changes.get(last + A_WEEK, 0) - blocks
    return max(accumulate(changes[day] for day in sorted(changes)), default=0)


def _first_week_and_last_day(rrule, first):
    rule = repeat.read(rrule)
    blocks = len(repeat.dates(rule, first, first, first + A_WEEK))
    if rule["count"]:
        return blocks, repeat.dates(rule, first, first, repeat.END)[-1]
    return blocks, max(first, rule["until"] or repeat.END)

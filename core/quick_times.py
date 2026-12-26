"""The words for a time and for a length: "at 9", "14:00-15:30", "3-4pm", "for 20 min". Times are minutes of the day."""

import re

from .clock import MINUTES_OF_A_DAY
from .quick_line import TAKEN, whole_words

NOON = 720


def _clock(name):
    """ "2pm", "2:30 pm", "14:30", "14.30" or "noon", in groups that begin with this name."""
    return (
        rf"(?:(?P<{name}_hour12>\d{{1,2}})(?:[:.](?P<{name}_minute12>[0-5]\d))?\s?(?P<{name}_half>am|pm)"
        rf"|(?P<{name}_hour24>[01]?\d|2[0-3])[:.](?P<{name}_minute24>[0-5]\d)"
        rf"|(?P<{name}_word>noon|midnight))"
    )


START, END = _clock("start"), _clock("end")
AT = r"(?:at\s+|@\s?)"
FROM_TO = whole_words(rf"(?:from\s+|at\s+)?{START}\s*(?:-|–|to|until)\s*(?:{END}|(?P<end_hour>[01]?\d|2[0-3]))")
HOUR_TO_TIME = whole_words(rf"(?:from\s+)?(?P<hour>\d{{1,2}})(?::(?P<minute>[0-5]\d))?\s*(?:-|–|to)\s*{END}")
ONE_TIME = whole_words(rf"{AT}?{START}")
AT_HOUR = whole_words(rf"{AT}(?P<hour>[01]?\d|2[0-3])")
AT_FOUR_DIGITS = whole_words(rf"{AT}(?P<hour>[01]\d|2[0-3])(?P<minute>[0-5]\d)")
NUMBERED_THING = re.compile(r"\b(v|version|release|chapter|section|part|number|no)$", re.IGNORECASE)

LENGTH_AS_CLOCK = whole_words(r"for\s+(?P<hours>[0-4]):(?P<minutes>[0-5]\d)")
LENGTH = whole_words(
    r"(?:for\s+)?(?:(?P<hours>\d{1,2}(?:[.,]5)?)\s?(?:h|hours?|hrs?)(?:\s?(?P<and_minutes>[0-5]?\d)(?:\s?(?:m|min|minutes?))?)?"
    r"|(?P<minutes>\d{1,3})\s?(?:m|min|mins|minutes?))"
)


def take_time(line):
    """(start, length). The length is None when only one time is there, and both are None when no time is there."""
    readers = (
        (FROM_TO, _from_to),
        (HOUR_TO_TIME, _hour_to_time),
        (ONE_TIME, _one_time),
        (AT_HOUR, _at_hour),
        (AT_FOUR_DIGITS, _at_four_digits),
    )
    for pattern, read in readers:
        found = line.take("time", pattern, read)
        if found:
            start, length = found
            return (start + NOON if _is_in_the_evening(line, start) else start), length
    return None, None


def _is_in_the_evening(line, start):
    """ "Tonight at 8" is 20:00, but "tonight at 8am" is what it says."""
    words = [piece["text"].lower() for piece in line.pieces]
    return "tonight" in words and 5 * 60 <= start < NOON and not words[-1].endswith("am")


def _minute_of(found, name):
    word, hour12, hour24 = (found[f"{name}_{group}"] for group in ("word", "hour12", "hour24"))
    if word:
        return NOON if word.lower() == "noon" else 0
    if hour24:
        return int(hour24) * 60 + int(found[f"{name}_minute24"])
    if not hour12 or not 1 <= int(hour12) <= 12:
        return None
    morning = int(hour12) % 12 * 60 + int(found[f"{name}_minute12"] or 0)
    return morning + NOON if found[f"{name}_half"].lower() == "pm" else morning


def _from_to(found):
    start = _minute_of(found, "start")
    end = int(found["end_hour"]) * 60 if found["end_hour"] else _minute_of(found, "end")
    if start is None or end is None:
        return None
    return start, (end - start) % MINUTES_OF_A_DAY


def _hour_to_time(found):
    """ "3-4pm" and "11-1pm": the start is the last such hour before the end."""
    end = _minute_of(found, "end")
    if end is None or not 1 <= int(found["hour"]) <= 12:
        return None
    morning = int(found["hour"]) % 12 * 60 + int(found["minute"] or 0)
    for start in (morning + NOON, morning):
        if 0 < end - start <= NOON:
            return start, end - start
    return None


def _one_time(found):
    start = _minute_of(found, "start")
    return None if start is None or _is_only_a_number(found) else (start, None)


def _is_only_a_number(found):
    """ "Version 3.14" and "Pay 12.50 for the frame" are no times. "At 9.30", "tomorrow 9.30" and "Dentist 9.30" are."""
    if not found["start_hour24"] or "." not in found[0] or found[0][0] in "aA@":
        return False
    before = found.string[: found.start()].rstrip()
    after = found.string[found.end() :].strip(TAKEN + " ,.")
    if before.endswith(TAKEN):
        return False
    is_usual_time = int(found["start_hour24"]) >= 6 and int(found["start_minute24"]) % 5 == 0
    return bool(after or NUMBERED_THING.search(before)) or not is_usual_time


def _at_hour(found):
    return int(found["hour"]) * 60, None


def _at_four_digits(found):
    return int(found["hour"]) * 60 + int(found["minute"]), None


def take_length_as_clock(line):
    """ "For 1:30" is a length. "For 19:30" is a time."""
    return line.take("length", LENGTH_AS_CLOCK, lambda found: int(found["hours"]) * 60 + int(found["minutes"]) or None)


def take_length(line):
    return line.take("length", LENGTH, _length)


def _length(found):
    shortest = 1
    if found["minutes"]:
        minutes = int(found["minutes"])
        if found[0].lower().endswith("m"):
            shortest = 5  # "2 m" is a cable, "2 min" is a length
    else:
        minutes = round(float(found["hours"].replace(",", ".")) * 60) + int(found["and_minutes"] or 0)
    return minutes if shortest <= minutes <= MINUTES_OF_A_DAY else None

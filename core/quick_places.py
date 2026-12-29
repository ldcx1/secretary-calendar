"""Read where a person will be, from plain words: "home 3 to 17 January", "studio 11 to 19 mon to fri for 3 weeks",
"home thursday until 14:00". Fixed patterns, no model.

Words that nobody understands are never dropped in silence: they are in `problem`, and the page adds nothing then."""

import re

from .quick_days import MONTHS, WEEKDAYS
from .quick_line import Line, whole_words
from .quick_spans import MONTH, TO, take_span

NAMES_OF_NO_PLACE = ("no place", "away")
# fmt: off
NO_MEANING = {
    "at", "in", "the", "from", "until", "till", "i", "am", "i'm", "i'll", "we", "we're", "are", "my", "our", "on",
    "be", "will", "going", "to", "and", "stay", "staying", "with", "only", "just", "there",
}
WORDS_OF_TIME = {
    "every", "each", "other", "next", "this", "until", "between", "except", "not", "through", "then", "for", "first",
    "second", "last", "mid", "or", "day", "days", "week", "weeks", "weekend", "weekends", "month", "months", "year",
    "morning", "afternoon", "evening", "night", "noon",
}
# fmt: on
# "Mar", "Sat" and "Sun" can be a part of a name.
NOT_IN_A_NAME = WORDS_OF_TIME | {
    name for name in (*WEEKDAYS, *MONTHS) if len(name) > len("sept") or name in ("june", "july")
}
AROUND_WORDS = " ,.;!?-–"
BETWEEN = re.compile(r"(?<!\w)between\s+(.{1,30}?)\s+and\s+", re.IGNORECASE)

HOUR = r"(\d{1,2})(?:[:.]([0-5]\d))?\s?(am|pm)?"
HOURS = whole_words(rf"(?:from\s+)?{HOUR}{TO}{HOUR}(?!\s+(?:of\s+)?(?:{MONTH})\b)")
UNTIL_HOUR = whole_words(rf"(?:until|till)\s+{HOUR}")
FROM_HOUR = whole_words(rf"(?:from|after|at)\s+{HOUR}")
END_OF_THE_DAY = "24:00"
NOON = 12


def read(text, now, places):
    """{place, is_no_place, first, last, hours, weekdays, always, new_place, unknown, problem}. What the words do not
    say is None.

    `always`: in each week from the first day on. `new_place`: the name of a place that is not in the calendar yet.
    `unknown`: the words that are left. `problem`: why nothing can be added yet, as a sentence for the person."""
    text = BETWEEN.sub(r"from \1 to ", str(text).replace("’", "'"))
    named = [place for place in [*places, *_no_places()] if _pattern_of(place).search(text)]
    named.sort(key=lambda place: -len(place["name"]))  # "Home office" is not "Home"
    found = [_read_with(place, text, now) for place in named or [None]]
    complete = [one for one in found if not one["problem"]]
    if len(complete) > 1:
        return {**complete[0], "problem": _which_place(named)}
    return (complete or found)[0]


def _no_places():
    return [{"id": None, "name": name} for name in NAMES_OF_NO_PLACE]


def _pattern_of(place):
    return re.compile(rf"(?<!\w){re.escape(place['name'])}(?!\w)", re.IGNORECASE)


def _which_place(named):
    names = [place["name"] for place in named]
    if len(set(names)) < len(names):
        return f"{len(names)} places have the name {names[0]}. Take the place from the list"
    return f"{' or '.join(reversed(names))}? Write the place at the end"


def _read_with(place, text, now):
    line = Line(text, ())
    if place:
        line.take("place", _pattern_of(place), lambda _: True)
    span = take_span(line, now)
    hours = _take_hours(line)
    left = [words for words in map(_without_ends, line.pieces_left()) if words]
    new_place = left[0] if not place and len(left) == 1 and _is_name(left[0]) else None
    unknown = None if new_place else ", ".join(left) or None
    return {
        "place": place["id"] if place else None,
        "is_no_place": bool(place) and place["id"] is None,
        "first": str(span.first) if span.first else None,
        "last": str(span.last) if span.last else None,
        "hours": hours,
        "weekdays": span.weekdays,
        "always": span.always,
        "new_place": new_place,
        "unknown": ", ".join(left) or None,
        "problem": _problem(unknown, span, place or new_place),
    }


def _problem(unknown, span, place):
    if unknown:
        return f"I do not understand: {unknown}"
    if span.question:
        return span.question
    if not span.first:
        return "When? For example: 3 to 17 January"
    return None if place else "Where? Write the name of a place"


def _without_ends(words):
    """ "I am with my parents" is "parents". In the middle of a name these words stay: "Bed and Breakfast"."""
    left = words.strip(AROUND_WORDS).split()
    while left and _bare(left[0]) in NO_MEANING:
        left.pop(0)
    while left and _bare(left[-1]) in NO_MEANING:
        left.pop()
    return " ".join(left).strip(AROUND_WORDS)


def _bare(word):
    return word.strip(AROUND_WORDS).lower()


def _is_name(words):
    return not re.search(r"\d", words) and not {_bare(word) for word in words.split()} & NOT_IN_A_NAME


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
    end = _hour(*found.groups()[3:]) if not _ends_in_the_afternoon(found) else _hour(found[4], found[5], "pm")
    return [begin, end] if begin and end and begin < end else None


def _ends_in_the_afternoon(found):
    """ "9 to 5" ends at 17:00."""
    has_a_half = found[3] or found[6]
    return not has_a_half and not found[2] and int(found[4]) < int(found[1]) < NOON and int(found[4]) > 0


def _same_half(found):
    """ "3 to 5pm" begins at 3 pm, and "11 to 3pm" at 11 am."""
    is_same = found[6] and int(found[1]) % NOON < int(found[4]) % NOON
    return found[6] if is_same else found[6] and "am"


def _hour(hour, minute, half):
    number = int(hour)
    if half:
        if not 1 <= number <= NOON:
            return None
        number = number % NOON + (NOON if half.lower() == "pm" else 0)
    if number == 24 and not int(minute or 0):
        return END_OF_THE_DAY
    return f"{number:02}:{minute or '00'}" if number < 24 else None

"""The calendar as an iCalendar file (RFC 5545), and the reader for files of other calendars.

The feed gives each day of a repeat as its own event. So a program that does not know a rule shows the right days."""

import re
import time
from datetime import UTC, datetime, timedelta
from itertools import chain

from . import clock, limits, place_lines, repeat, titles
from .clock import Wrong
from .fields import line

DAYS_BACK = 60
DAYS_AHEAD = 340
FEED_HEAD = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Secretary Calendar//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Secretary Calendar",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
]
MOST_LETTERS_OF_A_NOTE = 2000

SECONDS_FOR_REPEATS = 3
A_DAY_IN_ANOTHER_ZONE = timedelta(days=2)  # it can be the day before or after
FIELDS = (
    "SUMMARY",
    "DTSTART",
    "DTEND",
    "DURATION",
    "RRULE",
    "EXDATE",
    "RDATE",
    "RECURRENCE-ID",
    "STATUS",
    "UID",
    "DESCRIPTION",
    "CATEGORIES",
)
LENGTH = re.compile(r"P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?.*)?")
ZONE_NAME = re.compile(r'TZID="?((?<=")[^"]+(?=")|[^";:]+)')  # inside quotes a name can have ; and :
END_IN_UTC = re.compile(r"(?<=UNTIL=)\d{8}T\d{6}Z")
NAME_WITH_QUOTES = re.compile(r'((?:[^":]++|"[^"]*+")*+):(.*)', re.S)


class TooSlow(Wrong):
    """The repeats of a file need more time than a view of the calendar has."""


def feed(cal, notes=False):
    today = cal.now().date()
    start, end = today - timedelta(days=DAYS_BACK), today + timedelta(days=DAYS_AHEAD)
    zone = cal.zone
    with_age = cal.settings()["send_age"]
    places = {place["id"]: place["name"] for place in cal.store.all("place")}
    made_at = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")

    text = bytearray(_as_bytes(FEED_HEAD))  # the lines of a year in a list would take ten times the memory
    for block in chain(cal.each_item_block(start, end), cal.habit_blocks(start, end)):
        if not block["start"] or block["state"] in ("wont", "skipped"):
            continue
        lines = [
            "BEGIN:VEVENT",
            _uid(block["id"]),
            f"DTSTAMP:{made_at}",
            *_times_of_block(block, zone),
            "SUMMARY:" + _escape(titles.outside(block, with_age)),
        ]
        if block["kind"] == "special":
            lines.append("CATEGORIES:" + block["special"]["type"].upper())
        if block.get("place_id") in places:
            lines.append("LOCATION:" + _escape(places[block["place_id"]]))
        if notes and _has_a_note_for_others(block):
            note = cal.store.get("item", block["owner"].removeprefix("item:"))["note"]
            lines.append("DESCRIPTION:" + _escape(note[:MOST_LETTERS_OF_A_NOTE]))
        text += _as_bytes([*lines, "END:VEVENT"])
    text += _as_bytes(_lines_of_places(cal, start, end, made_at))
    return bytes(text + _as_bytes(["END:VCALENDAR"]))


def _lines_of_places(cal, start, end, made_at):
    """Where the person is, at the top of the day. It does not make the person busy."""
    which = cal.settings()["feed_places"]
    if which == "none":
        return
    for line_of_days in place_lines.lines(cal, start, end, every_day=which == "all"):
        yield from (
            "BEGIN:VEVENT",
            _uid_of_places(line_of_days),
            f"DTSTAMP:{made_at}",
            *_whole_days(line_of_days["start"], line_of_days["end"]),
            "SUMMARY:" + _escape(line_of_days["title"]),
            "CATEGORIES:PLACE",
        )
        if line_of_days["place"]:
            yield "LOCATION:" + _escape(line_of_days["place"])
        yield "END:VEVENT"


def _uid_of_places(line_of_days):
    """With the id of the place or of the stay: the same day in the feed of another person has another UID."""
    key, place_id = line_of_days["key"], line_of_days["place_id"]
    return _uid(f"{key}:{place_id}" if key.startswith("p:") and place_id else key)


def _uid(key):
    return f"UID:{key.replace(':', '-')}@secretary-calendar"


def _as_bytes(lines):
    return b"".join(_fold(row) + b"\r\n" for row in lines)


def _times_of_block(block, zone):
    if block["all_day"]:
        return _whole_days(block["start"], block["end"])
    start, end = (re.sub("[-:]", "", time) for time in clock.both(block["start"], block["end"], zone, "UTC"))
    return [f"DTSTART:{start}00Z", f"DTEND:{end}00Z"]


def _whole_days(start, end):
    return [
        f"DTSTART;VALUE=DATE:{start.replace('-', '')}",
        f"DTEND;VALUE=DATE:{end.replace('-', '')}",
        "TRANSP:TRANSPARENT",
    ]


def _has_a_note_for_others(block):
    """The note of a special day is about another person: it stays here."""
    return block["kind"] not in ("habit", "special") and block["note"]


def _escape(text):
    return str(text).replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _fold(text):
    """Lines of 75 bytes at most. A character of more bytes is never cut."""
    if len(text.encode()) <= 75:
        return text.encode()
    rows, row = [], b""
    for character in text:
        raw = character.encode()
        room = 74 if rows else 75  # each line after the first one begins with a space
        if len(row) + len(raw) > room:
            rows.append(row)
            row = b""
        row += raw
    return b"\r\n ".join([*rows, row])


def raw_events(text):
    """The events of a file as they stand there: [{NAME: [(name with its settings, value)]}].

    What stands in a part of an event is left out: an alarm has a text and a length of its own."""
    event, part = None, None
    unfolded = re.sub(r"\r?\n[ \t]", "", text)
    for row in re.split(r"\r?\n", unfolded):  # splitlines() also ends a line at U+2028, which can stand in a title
        name, _, value = row.partition(":")
        is_cut_inside_quotes = name.count('"') % 2
        if is_cut_inside_quotes and (whole := NAME_WITH_QUOTES.fullmatch(row)):
            name, value = whole.groups()
        key = name.split(";")[0].upper()
        if part:
            if key == "END" and value.upper() == part:
                part = None
        elif key == "BEGIN" and value.upper() == "VEVENT":
            event = {}
        elif event is None:
            continue
        elif key == "BEGIN":
            part = value.upper()
        elif key == "END" and value.upper() == "VEVENT":
            yield event
            event = None
        elif key in FIELDS:
            event.setdefault(key, []).append((name, value))


def value_of(event, key):
    """The first value of a field, or an empty text."""
    return event[key][0][1] if key in event else ""


def plain(value):
    """A text of a file without its signs before a comma or a new line."""
    return re.sub(r"\\([\\;,nN])", lambda sign: "\n" if sign[1] in "nN" else sign[1], value)


def events(text, start, end, zone):
    """The events of a file from start to the day before end: [{title, start, end, all_day}], and what is wrong with
    the others, in words for the person."""
    in_file = list(raw_events(text))
    own_days = {}  # one day of a repeat that moved or is cancelled is an event of its own
    for event in in_file:
        if "RECURRENCE-ID" in event and "UID" in event:
            own_days.setdefault(value_of(event, "UID"), []).append(event["RECURRENCE-ID"][0])

    found = []
    left_out = 0
    unknown_zones = set()
    ends = time.monotonic() + SECONDS_FOR_REPEATS
    first, last = (f"{day:%Y%m%d}" for day in (start - A_DAY_IN_ANOTHER_ZONE, end + A_DAY_IN_ANOTHER_ZONE))
    for event in in_file:
        if not _can_be_between(event, first, last):
            continue
        if time.monotonic() > ends:
            raise TooSlow("its repeats take too long to count")
        try:
            days = _days_of(event, start, end, zone, own_days.get(value_of(event, "UID"), []))
        except (Wrong, ValueError, KeyError, OverflowError):
            left_out += 1
            continue
        found += days
        if days and not days[0]["all_day"]:
            unknown_zones |= _unknown_zone(event)
        if len(found) > limits.MOST_FROM_OUTSIDE:
            break
    problems = left_out_in_words(left_out)
    if unknown_zones:
        problems.append(f"unknown time zone {line(', '.join(sorted(unknown_zones)), 100)}, so it uses {zone}")
    return found, problems


def left_out_in_words(count):
    return [f"{count} of its dates cannot be read, or are too long. They are left out"] if count else []


def _can_be_between(event, first, last):
    """This looks only at the digits of the days. To read each time of a large file takes ten times as long."""
    begins = value_of(event, "DTSTART")[:8]
    ends = value_of(event, "DTEND")[:8]
    has_known_end = ends and "RRULE" not in event
    if not begins.isdigit():
        return True  # nobody knows when it is, so it counts as left out
    return begins <= last and not (has_known_end and max(begins, ends) < first)


def _days_of(event, start, end, zone, own_days):
    """The days of one event. `own_days`: the days of its repeat that are events of their own."""
    if value_of(event, "STATUS").upper() == "CANCELLED":
        return []
    title = line(plain(value_of(event, "SUMMARY")), 200) or "(no title)"
    zone_of_rule = _zone_of_rule(event, zone)
    begin, finish = times(event, zone_of_rule)
    rule = rule_of(event, begin, zone_of_rule)
    limits.check({"start": begin, "end": finish, "rrule": rule})
    first_day = clock.to_day(begin[:10])
    span = clock.to_day(finish[:10]) - first_day
    days = [first_day]
    if "RRULE" in event:
        first, last = start - span - A_DAY_IN_ANOTHER_ZONE, end + A_DAY_IN_ANOTHER_ZONE
        dates = repeat.dates(rule, first_day, first, last)
        left_out = days_named([*event.get("EXDATE", []), *own_days], zone_of_rule)
        days = [day for day in dates if str(day) not in left_out]

    found = []
    for day in days:
        day_start, day_end = str(day) + begin[10:], str(day + span) + finish[10:]
        all_day = len(day_start) == 10
        if not all_day:
            day_start, day_end = clock.both(day_start, day_end, zone_of_rule, zone)
        if day_start[:10] < str(end) and day_end > str(start):
            found.append({"title": title, "start": day_start, "end": day_end, "all_day": all_day})
    return found


def rule_of(event, begin, zone):
    """The rule of an event that begins at `begin` on the wall of this zone. An end with an hour in UTC becomes the last
    day of the repeat: repeat.py counts only days."""
    rule = value_of(event, "RRULE")
    end = END_IN_UTC.search(rule)
    has_no_end = not end or int(end[0][:4]) >= repeat.END.year
    if has_no_end or clock.is_day(begin):
        return rule
    last = when("", end[0], zone)
    last_day = clock.to_day(last[:10])
    if last[11:] < begin[11:]:
        last_day -= timedelta(days=1)
    return rule.replace(end[0], str(last_day).replace("-", ""))


def times(event, zone):
    """The start and the end of an event on the wall of a zone. An end that is not after the start does not count."""
    begin = when(*event["DTSTART"][0], zone)
    finish = when(*event["DTEND"][0], zone) if "DTEND" in event else ""
    if len(finish) == len(begin) and finish > begin:
        return begin, finish
    if len(begin) == 10:
        return begin, str(clock.to_day(begin) + _length(event, all_day=True))
    return begin, clock.wall(clock.to_wall(begin) + _length(event, all_day=False))


def _length(event, all_day):
    """The length that the event names, or one day, or 30 minutes."""
    named = LENGTH.fullmatch(value_of(event, "DURATION")) if "DTEND" not in event else None
    weeks, days, hours, minutes = (int(number or 0) for number in named.groups()) if named else (0, 0, 0, 0)
    if all_day:
        return timedelta(weeks=weeks, days=days) or timedelta(days=1)
    return timedelta(weeks=weeks, days=days, hours=hours, minutes=minutes) or timedelta(minutes=30)


def when(name, value, zone):
    """A time of a file on the wall of a zone, or a day. `name` can hold the zone of the time."""
    if re.fullmatch(r"\d{8}", value):
        return str(datetime.strptime(value, "%Y%m%d").date())
    time = datetime.strptime(value.rstrip("Z"), "%Y%m%dT%H%M%S")
    source = "UTC" if value.endswith("Z") else named_zone(name) or zone
    return clock.wall(clock.move(time, source, zone))


def days_named(fields, zone):
    """The days in some EXDATE or RECURRENCE-ID fields. One field can name some days."""
    return {when(name, value, zone)[:10] for name, values in fields for value in values.split(",")}


def _zone_of_rule(event, zone):
    """The zone in which the rule of an event counts its days."""
    name, value = event["DTSTART"][0]
    if value.endswith("Z") and not ZONE_NAME.search(name):
        return "UTC"
    return named_zone(name) or zone


def _unknown_zone(event):
    """{the name of the zone in the start of an event} when nobody knows this zone."""
    name, value = event["DTSTART"][0]
    named = ZONE_NAME.search(name)
    return {named[1]} if named and not value.endswith("Z") and not named_zone(name) else set()


def named_zone(name):
    """The zone in the name of a field, or None when there is no zone or one that is not known."""
    found = ZONE_NAME.search(name)
    try:
        return clock.zone(found[1]).key if found else None
    except Wrong:
        return None

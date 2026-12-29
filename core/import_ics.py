"""The reader for a calendar file of another program (iCalendar). ics.py reads its fields."""

import re

from . import clock, ics, limits, repeat, special
from .clock import Wrong
from .fields import body, line
from .import_entry import NO_TITLE, check_size, special_day


def read(cal, text):
    """The entries of the file, and the problems in words for the person."""
    events, moved, cancelled = _sort_events(text)
    named = re.search(r"^X-WR-CALNAME[^:\n]*:(.+)$", text, re.M)
    list_name = line(named[1], 80) if named else "Imported"
    zone = cal.zone
    entries, problems = [], []
    for number, (uid, event) in enumerate(events):
        title = _title(event) or NO_TITLE
        own_zone = _zone(event, title, zone, problems)
        try:
            start, end = ics.times(event, own_zone)
            limits.check({"start": start, "end": end})
        except Wrong as error:
            problems.append(f"{title}: {error}. It is left out")
            continue
        except (ValueError, KeyError, OverflowError):
            problems.append(f"{title}: its time cannot be read. It is left out")
            continue
        entry = {
            "title": title,
            "kind": "event",
            "start": start,
            "end": end,
            "all_day": int(len(start) == 10),
            "tz": own_zone,
            "state": "open",
            "tags": [],
            "priority": 0,
            "note": body(ics.plain(ics.value_of(event, "DESCRIPTION"))),
            "source": "ics:" + (line(uid, 200) if uid else f"{title}/{start}"),
            "order": number,
            "list": list_name,
        }
        kind = _special_kind(event)
        if kind:
            entry.update(special_day(cal, title, kind, start, problems))
        elif "RRULE" in event:
            entry.update(_repeat(event, moved.get(uid, []), cancelled.get(uid, []), entry, problems))
        if "RDATE" in event:
            problems.append(f"{title}: the file names more single days for it. They are left out")
        entries.append(entry)
    tasks = len(re.findall(r"^BEGIN:VTODO\s*$", text, re.M | re.I))
    if tasks:
        words = f"From a calendar file this import takes only events. Tasks that are left out: {tasks}"
        problems.insert(0, words)  # the page shows only the first ones
    return entries, problems


def _sort_events(text):
    """[(uid, event)], and for each repeat the days that moved and the days that do not take place."""
    events, moved, cancelled = [], {}, {}
    changed_days = 0
    for number, event in enumerate(ics.raw_events(text), 1):
        changed_days += sum(days.count(",") + 1 for _, days in event.get("EXDATE", [])) + ("RECURRENCE-ID" in event)
        check_size(number, changed_days)
        uid = ics.value_of(event, "UID")
        is_cancelled = ics.value_of(event, "STATUS").upper() == "CANCELLED"
        is_one_day = "RECURRENCE-ID" in event
        if is_cancelled and is_one_day:
            cancelled.setdefault(uid, []).append(event["RECURRENCE-ID"][0])
        elif is_cancelled or "DTSTART" not in event:
            continue
        elif is_one_day:
            moved.setdefault(uid, []).append(event)
        else:
            events.append((uid, event))

    repeats = {uid for uid, _ in events}
    for uid, days in moved.items():
        if uid not in repeats:  # the file does not have the repeat: each day is an event like the others
            events += [(f"{uid}/{ics.value_of(day, 'RECURRENCE-ID')}", day) for day in days]
    return events, moved, cancelled


def _title(event):
    return line(ics.plain(ics.value_of(event, "SUMMARY")))


def _zone(event, title, zone, problems):
    name, value = event["DTSTART"][0]
    named = ics.ZONE_NAME.search(name)
    if not named:
        is_repeat_in_utc = value.endswith("Z") and "RRULE" in event
        return "UTC" if is_repeat_in_utc else zone
    try:
        return str(clock.zone(named[1]))
    except Wrong:
        problems.append(f"{title}: unknown time zone {line(named[1], 40)}, so it uses {zone}")
        return zone


def _special_kind(event):
    """The type of a special day that the CATEGORIES of an event name, or None."""
    names = {name.strip().lower() for _, value in event.get("CATEGORIES", []) for name in value.split(",")}
    return min(names & set(special.TYPES), default=None)


def _repeat(event, moved, cancelled, entry, problems):
    title, zone = entry["title"], entry["tz"]
    rule = ics.value_of(event, "RRULE")
    try:
        return {
            "rrule": repeat.write(repeat.read(ics.rule_of(event, entry["start"], zone))),
            "gone": sorted(ics.days_named([*event.get("EXDATE", []), *cancelled], zone)),
            "moved": _moved_days(moved, title, zone, problems),
        }
    except (Wrong, ValueError, OverflowError) as error:
        problems.append(f"{title}: {error}. It is there one time, and the rule is in its note")
        return {"note": f"{entry['note']}\n\nRepeat, as the file says it: {line(rule, 200)}".strip()}


def _moved_days(events, title, zone, problems):
    found = []
    for event in events:
        name, value = event["RECURRENCE-ID"][0]
        day = ics.when(name, value, zone)[:10]
        try:
            start, end = ics.times(event, zone)
            limits.check({"start": start, "end": end})
        except (Wrong, ValueError, OverflowError):
            problems.append(f"{title}: its new time for {day} cannot be used. This day stays as the repeat says it")
        else:
            found.append((day, start, end, _title(event) or title))
    return found

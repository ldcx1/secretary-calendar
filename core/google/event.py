"""What Google must have: an entry for each block of the calendar, and its form as an event.

Both sides are compared as entries: {title, start, end, place, note}. A day is "2026-12-28".
An hour is in UTC and to the minute: "2026-12-28T13:00Z"."""

import base64
import hashlib
from datetime import UTC, datetime, timedelta

from .. import clock, titles

DAYS_BACK = 30
DAYS_AHEAD = 180  # for repeats and habits
DAYS_FAR_AHEAD = 3650  # for single entries
MOST_LETTERS_OF_A_NOTE = 8000
MARK = "secretaryCalendar"  # the name of our key inside an event


def wanted_entries(cal, setting):
    """{key of the block: entry}. `setting` is what the owner chose for the copy in Google."""
    today = cal.now().date()
    first, last = today - timedelta(days=DAYS_BACK), today + timedelta(days=DAYS_AHEAD)
    zone = cal.zone
    choices = {row["id"]: row["google"] or "all" for row in cal.store.all("list")}
    places = {place["id"]: place["name"] for place in cal.store.all("place")}
    notes = _notes(cal) if setting["notes"] else {}
    with_age = cal.settings()["send_age"]

    entries = {}
    for block in _blocks(cal, setting, first, last):
        list_id = block.get("list_id")  # a habit has none
        choice = choices.get(list_id, "none") if list_id else "all"
        is_special_in_a_busy_list = choice == "busy" and block["kind"] == "special"
        if choice == "none" or block["state"] in ("wont", "skipped") or is_special_in_a_busy_list:
            continue
        start, end = _times(block, zone)
        if choice == "busy":
            entries[block["id"]] = _entry("Busy", start, end)
        else:
            place = places.get(block.get("place_id"), "")
            note = notes.get(block["owner"], "")
            entries[block["id"]] = _entry(titles.outside(block, with_age), start, end, place, note)
    if setting["places"]:
        entries.update(_places_of_days(cal.places(first, last), places))
    return entries


def _entry(title, start, end, place="", note=""):
    return {"title": title, "start": start, "end": end, "place": place, "note": note}


def _notes(cal):
    """The note of a special day is about another person: it stays here."""
    items = cal.store.all("item", "note != '' AND kind != 'special'")
    return {f"item:{item['id']}": item["note"][:MOST_LETTERS_OF_A_NOTE] for item in items}


def _blocks(cal, setting, first, last):
    without_repeat = " AND rrule IS NULL AND kind != 'special'"
    blocks = cal.item_blocks(first, last)
    blocks += cal.item_blocks(last, last + timedelta(days=DAYS_FAR_AHEAD), without_repeat)
    if setting["habits"]:
        blocks += [block for block in cal.habit_blocks(first, last) if block["start"]]
    return blocks


def _times(block, zone):
    if block["all_day"]:
        return block["start"], block["end"]
    start, end = clock.both(block["start"], block["end"], zone, "UTC")
    return f"{start}Z", f"{end}Z"


def _places_of_days(days, names):
    entries = {}
    for day, info in days.items():
        there = [names[place] for _, place in info["parts"] if place in names]
        if there:
            next_day = str(clock.to_day(day) + timedelta(days=1))
            entries[f"p:{day}"] = _entry(" → ".join(there), day, next_day)
    return entries


def is_day(time):
    return len(time) == len("2026-12-28")


def is_near(entry, today):
    """Is a new event of Google at a time that the copy looks at?"""
    is_not_over = entry["end"][:10] > str(today - timedelta(days=DAYS_BACK))
    is_not_too_far = entry["start"][:10] < str(today + timedelta(days=DAYS_FAR_AHEAD))
    return is_not_over and is_not_too_far


def is_same(entry, other):
    """The same title at the same time. The place and the text can differ."""
    return bool(entry and other) and all(entry[field] == other[field] for field in ("title", "start", "end"))


def gid_of(key, deleted_before=0):
    """The name of an event in Google, made from the key of its block. So a second round makes no double.

    In Google the name of a deleted event is never free again, so the next event of this block needs another one."""
    digest = hashlib.sha256(f"{key}|{deleted_before}".encode()).digest()
    return base64.b32hexencode(digest[:20]).decode().lower()


def key_in(event):
    """The key of the block that the event was made from, or an empty text."""
    private = (event.get("extendedProperties") or {}).get("private") or {}
    return private.get(MARK) or ""


def read(event):
    """The entry in an event of Google."""
    return {
        "title": str(event.get("summary") or ""),
        "start": _read_time(event["start"]),
        "end": _read_time(event["end"]),
        "place": str(event.get("location") or ""),
        "note": str(event.get("description") or ""),
    }


def _read_time(side):
    if side.get("date"):
        return str(side["date"])
    moment = datetime.fromisoformat(str(side["dateTime"]).replace("Z", "+00:00"))
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%MZ")


def write(key, entry, zone, sent=None, event=None):
    """The event for an entry. What the owner set in Google (a colour, an alarm, a guest) stays.

    `event` is the one that is there already, and `sent` is the entry that made it."""
    body = dict(event) if event else {"transparency": "transparent" if is_day(entry["start"]) else "opaque"}
    body.pop("recurrence", None)  # each day of a repeat is an event of its own
    extended = body.get("extendedProperties") or {}
    private = {**(extended.get("private") or {}), MARK: key}
    body["summary"] = entry["title"]
    body["start"] = _write_time(entry["start"], zone)
    body["end"] = _write_time(entry["end"], zone)
    body["extendedProperties"] = {**extended, "private": private}
    for ours, theirs in (("place", "location"), ("note", "description")):
        if entry[ours]:
            body[theirs] = entry[ours]
        elif sent and sent[ours]:
            body.pop(theirs, None)
    return body


def _write_time(time, zone):
    return {"date": time} if is_day(time) else {"dateTime": time[:16] + ":00Z", "timeZone": zone}

"""The way back: what changed in Google goes into the calendar.

Back come only a new time, a new title, a delete, and a new event with its place and its text. When both sides changed,
the version here wins."""

import contextlib
import time
from typing import NamedTuple

from .. import clock, titles
from ..clock import Wrong
from ..fields import line
from .door import Problem, reason_of
from .event import is_day, is_near, is_same, key_in, read

# More deletes than this in one hour are not believed: the owner must say yes.
MOST_DELETES = 10
FEW_DELETES = 2
MOST_DELETES_PART = 0.2
SECONDS_TO_COUNT_DELETES = 3600

DONE_MARK = "✓ "


class Gone(Exception):
    """The whole calendar is away."""


class Changes(NamedTuple):
    events: list
    sync_token: str  # Google gives the changes after this one in the next round
    is_full_list: bool


def read_changes(door, calendar_path, sync_token):
    """The events that changed since the round of the token, or all events without a token."""
    events, page = [], None
    while True:
        query = {"maxResults": 250, "syncToken": sync_token, "pageToken": page}
        given = {name: value for name, value in query.items() if value}
        status, answer = door.ask("GET", f"{calendar_path}/events", **given)
        is_token_too_old = status == 410 and sync_token
        if is_token_too_old:
            return read_changes(door, calendar_path, None)
        if status in (404, 410):
            _look_for_the_calendar(door, calendar_path)
            raise Problem("Google did not give the events")
        if status != 200:
            raise Problem(f"Google did not give the events ({status} {reason_of(answer)})")
        events += [event for event in answer.get("items") or [] if isinstance(event, dict) and event.get("id")]
        page = answer.get("nextPageToken")
        if not page:
            return Changes(events, answer.get("nextSyncToken"), sync_token is None)


def _look_for_the_calendar(door, calendar_path):
    """Look two times before the calendar counts as gone."""
    status, _ = door.ask("GET", calendar_path)
    if status in (404, 410):
        raise Gone


class Taker:
    """One time through the changes."""

    def __init__(self, copy, changes):
        self.copy = copy
        self.cal = copy.cal
        self.store = copy.cal.store
        self.memory = copy.memory
        self.setting = copy.setting
        self.changes = changes
        self.known = {row["gid"]: row for row in self.memory.events()}
        self.known_keys = {row["key"] for row in self.known.values()}
        self.wanted = copy.wanted()
        self.taken = {}  # {key: event}
        # The events that cannot be an entry here: {gid: title}. The settings show them.
        self.others = {} if changes.is_full_list else self.memory.get("others", {})

    def run(self):
        """Take the changes. The answer: the events that wait for the owner, so nobody touches them."""
        deleted = self._deleted_rows()
        to_remove = [row for row in deleted if row["key"] in self.wanted and row["etag"]]
        answer = self.memory.get("answer")
        deletes = self._deletes_of_the_last_hour()
        is_answered = answer in ("again", "deleted")
        if self.setting["back"] and not is_answered and self._are_too_many(len(to_remove), deletes):
            self.memory.pause("deleted", count=len(to_remove), of=len(self.known))
            return self._events_with_a_new_version()

        if self.changes.is_full_list:
            self._send_the_missing_again()
        self._take_deletes(deleted, len(to_remove), answer)
        self._take_events()
        self._do_not_send_back_what_came()
        if to_remove and self.setting["back"] and not is_answered:
            deletes.append([time.time(), len(to_remove)])
        self.memory.put(sync=self.changes.sync_token, others=self.others, deletes=deletes, paused=None, answer=None)
        return set()

    def _deleted_rows(self):
        cancelled = [event["id"] for event in self.changes.events if event.get("status") == "cancelled"]
        return [self.known[gid] for gid in cancelled if gid in self.known]

    def _deletes_of_the_last_hour(self):
        since = time.time() - SECONDS_TO_COUNT_DELETES
        return [[at, count] for at, count in self.memory.get("deletes", []) if at > since]

    def _are_too_many(self, new, deletes):
        count = new + sum(count for _, count in deletes)
        is_a_large_part = count > FEW_DELETES and count > MOST_DELETES_PART * len(self.known)
        return new > 0 and (count > MOST_DELETES or is_a_large_part)

    def _events_with_a_new_version(self):
        def is_known(event):
            row = self.known.get(event["id"])
            return row and row["etag"] and row["etag"] == event.get("etag")

        return {event["id"] for event in self.changes.events if not is_known(event)}

    def _send_the_missing_again(self):
        """What is missing in a full list does not count as deleted."""
        there = {event["id"] for event in self.changes.events}
        for gid, row in self.known.items():
            if gid not in there:
                self.memory.make_event_again(row)

    def _take_deletes(self, rows, count, answer):
        one_change = contextlib.nullcontext()
        if answer == "deleted" and count:
            one_change = self.store.change("google", f"Removed in Google: {count} entries")
        with one_change:
            for row in rows:
                entry = self.wanted.get(row["key"])
                if entry is None:
                    self.memory.forget_event(row["key"])
                elif not self.setting["back"] or answer == "again" or not self._remove(row, entry):
                    self.memory.make_event_again(row)

    def _remove(self, row, entry):
        """Put it into the bin. False: it stays here."""
        if entry != row["sent"]:
            note = f"Deleted in Google, changed here: {entry['title']}. It stays, and it is sent again"
            self.store.note("google", note)
            return False
        kind, name, day = self._parts_of(row["key"])
        if kind == "fixed":
            return False
        try:
            with self.store.change("google", f"Removed in Google: {entry['title']}"):
                if kind == "habit":
                    self.cal.set_occurrence(name, day, {"state": "gone"}, "google")
                else:
                    self.cal.remove(name, "google", day, "one")
                self.memory.forget_event(row["key"])
            return True
        except Wrong:
            return False

    def _take_events(self):
        for event in self.changes.events:
            if event.get("status") == "cancelled":
                self.others.pop(event["id"], None)
                continue
            row = self.known.get(event["id"])
            try:
                seen = read(event)
            except (KeyError, ValueError, TypeError, AttributeError, OverflowError):
                if row:
                    self._refuse(row, event, event.get("summary"), "Its time is not possible here")
                continue
            if row is None:
                self._take_unknown(event, seen)
            elif row["etag"] and row["etag"] != event.get("etag"):
                self._take_new_version(row, event, seen)

    def _take_new_version(self, row, event, seen):
        key, entry = row["key"], self.wanted.get(row["key"])
        if event.get("recurrence"):
            self._refuse_repeat(row, event, is_too_old=entry is None and not is_near(seen, self.cal.now().date()))
        elif seen == row["seen"]:  # only a colour or an alarm
            self.memory.save_event(key, event, sent=row["sent"])
        elif is_same(entry, seen):  # the same change on both sides
            sent = row["sent"] or entry
            self.memory.save_event(key, event, sent={**entry, "place": sent["place"], "note": sent["note"]})
        elif entry is None or not self.setting["back"]:
            self.memory.send_again(row, event)
        elif entry != row["sent"]:
            note = f"Changed here and in Google: {entry['title']}. The version from here stays"
            self.store.note("google", note)
            self.memory.send_again(row, event)
        else:
            self._take_change(row, event, seen, entry["title"])

    def _take_change(self, row, event, seen, title):
        key = row["key"]
        try:
            data = self._difference(row["seen"] or {}, seen)
            if not data:  # the place or the text: they stay as they are in Google
                self.memory.save_event(key, event, sent=row["sent"])
                return
            with self.store.change("google", f"Changed in Google: {title}"):
                self._change_here(key, data)
                self.memory.send_again(row, event)
            self.taken[key] = event
        except (Wrong, OverflowError) as problem:
            self._refuse(row, event, title, problem)

    def _refuse_repeat(self, row, event, is_too_old):
        """All days of a repeat go when the copy deletes its first day. So the event loses the repeat before that. When
        this program did not run for so long that the first day is too old already, the event is not ours any more."""
        if is_too_old:
            self.memory.forget_event(row["key"])
            self.others[event["id"]] = line(event.get("summary"))
        else:
            self._refuse(row, event, event.get("summary"), "Make a repeat in the calendar, not in Google")

    def _refuse(self, row, event, title, why):
        self.store.note("google", f"Not taken from Google: {line(title)}. {why}")
        self.memory.refuse_change(row, event)

    def _difference(self, before, seen):
        data = {}
        if seen["title"] != before.get("title"):
            data["title"] = seen["title"].removeprefix(DONE_MARK)
        if (seen["start"], seen["end"]) != (before.get("start"), before.get("end")):
            data.update(self._times_here(seen))
        return data

    def _change_here(self, key, data):
        kind, name, day = self._parts_of(key)
        if kind == "habit" and "start" in data and not data["all_day"]:
            self.cal.set_occurrence(name, day, {"start": data["start"], "end": data["end"]}, "google")
            return
        if kind != "item":
            raise Wrong("this stays as it is here")
        if self._is_busy(self.store.get("item", name)["list_id"]):
            data.pop("title", None)  # the real title never was in Google
        if "title" in data:
            data["title"] = data["title"].removeprefix(titles.task_above(self.cal.item(name)))
        if data:
            self.cal.change(name, self.cal.in_zone_of(name, data), "google", day, "one")

    def _is_busy(self, list_id):
        """Does this list send only "Busy"?"""
        return (self.store.get("list", list_id) or {}).get("google") == "busy"

    def _take_unknown(self, event, seen):
        key = key_in(event)
        if key and key not in self.known_keys:
            if key in self.wanted:  # from a round that broke
                self._connect(key, event)
                return
            is_own_repeat = event.get("recurrence")
            if not is_own_repeat and not self._is_newer_than_the_data(key):
                if self.setting["back"]:
                    self._bring_back(key, seen)
                self._connect(key, event)  # if nobody wants it here, the next step removes it there
                return
        if self.setting["back"] and is_near(seen, self.cal.now().date()):
            self._add(event, seen)

    def _connect(self, key, event):
        self.memory.save_event(key, event)
        self.known_keys.add(key)

    def _is_newer_than_the_data(self, key):
        """After an older backup, an entry can be only in Google. It has no row here, so it comes as a new one."""
        kind, _, _ = self._parts_of(key)
        is_single_entry = key.startswith("i:") and key.endswith(":")
        return kind == "fixed" and is_single_entry

    def _bring_back(self, key, seen):
        """The owner took it out of the bin of Google."""
        kind, name, day = self._parts_of(key)
        title = f"Back from the bin of Google: {line(seen['title'])}"
        with contextlib.suppress(Wrong), self.store.change("google", title):
            if kind == "habit":
                self.cal.set_occurrence(name, day, {"state": "open"}, "google")
            elif kind == "item" and day:
                self.cal.set_state(name, "open", "google", day)
            elif kind == "item":
                self.cal.restore(name, "google")

    def _add(self, event, seen):
        title = line(seen["title"].removeprefix(DONE_MARK)) or "No title"
        is_repeat = event.get("recurrence") or event.get("recurringEventId")
        if is_repeat or event.get("eventType", "default") != "default":
            self.others[event["id"]] = title
            return
        list_id = self.setting["list"] if self.store.get("list", self.setting["list"]) else "inbox"
        try:
            with self.store.change("google", f"New in Google: {title}"):
                note = "\n".join(filter(None, (seen["place"], seen["note"])))
                data = {"kind": "event", "title": title, "list_id": list_id, "note": note, **self._times_here(seen)}
                item = self.cal.add(data, "google")
                key = f"i:{item['id']}:"
                # As if they came from here: then `write` removes the place and the text there.
                self.memory.save_event(key, event, sent=seen if self._is_busy(list_id) else None)
            self.taken[key] = event
            self.others.pop(event["id"], None)
        except Wrong:
            self.others[event["id"]] = title

    def _do_not_send_back_what_came(self):
        if not self.taken:
            return
        entries = self.copy.wanted()
        for key, event in self.taken.items():
            if is_same(entries.get(key), read(event)):
                self.memory.save_event(key, event, sent=entries[key])

    def _parts_of(self, key):
        """The kind, the id and the day in the key of a block: "i:<item>:<day>", "h:<habit>:<day>", and "p:<day>" or
        "s:<stay>" for places.

        The kind "fixed" cannot change from Google: a special day, the places of a day, or an item without a row."""
        letter, _, rest = key.partition(":")
        name, _, day = rest.partition(":")
        if letter == "h":
            return "habit", name, day
        item = self.store.get("item", name) if letter == "i" else None
        kind = "item" if item and item["kind"] != "special" else "fixed"
        return kind, name, day or None

    def _times_here(self, seen):
        """The time of an event on the wall of the calendar."""
        if is_day(seen["start"]):
            return {"start": seen["start"], "end": seen["end"], "all_day": True}
        zone = self.cal.zone
        start, end = (clock.move(clock.to_wall(time[:16]), "UTC", zone) for time in (seen["start"], seen["end"]))
        return {"start": clock.wall(start), "end": clock.wall(end), "all_day": False}

"""One round of the copy: first take what changed in Google (take.py), then send what is different here."""

import contextlib

from .. import clock
from .door import Problem, reason_of
from .event import gid_of, wanted_entries, write
from .memory import Lease, Memory
from .take import Gone, Taker, read_changes

MOST_NAMES = 60  # tries for one block, when the events with the names before were deleted

# What Google says about a changed event
SENT = "sent"
GONE = "gone"
CHANGED = "changed"


class Copy:
    """`door` is None when nothing is asked from Google."""

    def __init__(self, cal, door):
        self.cal = cal
        self.door = door
        self.memory = Memory(cal.store)
        self.setting = cal.settings()["google"]

    def wanted(self):
        return wanted_entries(self.cal, self.setting)

    def round(self):
        with self.alone():
            if self.memory.get("answer") == "new":
                self.memory.forget_calendar()
            self._make_calendar()
            for is_last_try in (False, False, True):
                waiting = self._take()
                sender = Sender(self)
                look_again = sender.run(waiting, is_last_try)
                if not look_again:
                    break
            count = len(self.memory.events())
            self.memory.put(last_ok=clock.stamp(), count=count, refused=sender.refused or None, error=None)

    @contextlib.contextmanager
    def alone(self):
        """Only one program at a time does a round. Each request renews the lease, so a long round keeps it."""
        lease = Lease(self.memory)
        lease.take()
        self.door.before_request = lease.renew
        try:
            yield
        finally:
            self.door.before_request = lambda: None
            lease.give_back()

    def _make_calendar(self):
        """Our own calendar in the account. It is made one time."""
        if self.memory.get("calendar"):
            return
        calendar = {"summary": self.setting["name"], "timeZone": self.cal.zone}
        status, answer = self.door.ask("POST", "/calendars", calendar)
        if status >= 300 or not answer.get("id"):
            raise Problem(f"Google did not make the calendar ({status} {reason_of(answer)})")
        self.memory.put(calendar=answer["id"])

    def _take(self):
        """The answer: the events that wait for the owner."""
        try:
            changes = read_changes(self.door, self.memory.calendar_path, self.memory.get("sync"))
        except Gone:
            self.memory.pause("gone")
            raise Problem("The calendar in Google is not there any more. Say in the settings what to do") from None
        is_quiet = not changes.events and not changes.is_full_list and not self.memory.get("answer")
        if is_quiet:  # most rounds are, and the Taker compares each entry of the calendar
            self.memory.put(sync=changes.sync_token, paused=None)
            return set()
        return Taker(self, changes).run()


class Sender:
    """One time through all entries: delete, make and change events until Google has what the calendar wants.

    `refused` counts the entries that Google does not take."""

    def __init__(self, copy):
        self.memory = copy.memory
        self.door = copy.door
        self.zone = copy.cal.zone
        self.today = copy.cal.now().date()
        self.wanted = copy.wanted()
        self.events_path = f"{self.memory.calendar_path}/events"
        self.refused = 0

    def run(self, waiting, is_last_try):
        """Send what is different. True: an event changed in Google in the meantime, so look there again first.

        `waiting`: the events that nobody touches, because the owner must answer first."""
        known = {row["key"]: row for row in self.memory.events()}
        self._delete([row for key, row in known.items() if key not in self.wanted])
        look_again = False
        for key in self._nearest_first():
            entry, row = self.wanted[key], known.get(key)
            if row is None:
                self._make(key, entry)
            elif row["gid"] in waiting:
                continue
            elif not row["etag"]:
                self._make(key, entry, deleted_gid=row["gid"])
            elif row["sent"] != entry:
                result = self._update(key, entry, row["gid"], row["etag"], row["sent"])
                look_again = look_again or result != SENT
                if result == GONE and is_last_try:
                    # Google did not name this delete in its list of changes: the version here stays.
                    self.memory.make_event_again(row)
        return look_again

    def _nearest_first(self):
        def distance(key):
            start = self.wanted[key]["start"]
            days_away = abs((clock.to_day(start[:10]) - self.today).days)
            return days_away, start

        return sorted(self.wanted, key=distance)

    def _delete(self, rows):
        for row in rows:
            status, _ = self.door.ask("DELETE", f"{self.events_path}/{row['gid']}")
            if status < 300 or status in (404, 410):
                if row["sent"] and row["sent"]["end"][:10] > str(self.today):  # one that is over does not come back
                    self.memory.set_first_free_name(row["key"], self._name_after(row["key"], row["gid"]))
                self.memory.forget_event(row["key"])
            else:
                self.refused += 1

    def _make(self, key, entry, deleted_gid=None):
        """Make an event. A name can be used up by a deleted event: then take the next one."""
        event = write(key, entry, self.zone)
        first = self._name_after(key, deleted_gid) if deleted_gid else self.memory.first_free_name(key)
        for number in range(first, first + MOST_NAMES):
            gid = gid_of(key, number)
            status, answer = self.door.ask("POST", self.events_path, {**event, "id": gid})
            if status == 200:
                self.memory.save_event(key, answer, sent=entry)
                self._remember_name(key, number)
                return
            if status == 404:
                raise Problem("The calendar in Google is not there")
            is_name_in_use = status == 409
            if not is_name_in_use:
                break
            if self._take_over(key, entry, gid):
                self._remember_name(key, number)
                return
            self._remember_name(key, number + 1)
        self.refused += 1

    def _remember_name(self, key, number):
        """Most blocks have one event for all of their life: nothing is stored for the first name."""
        if number:
            self.memory.set_first_free_name(key, number)

    def _name_after(self, key, deleted_gid):
        first = self.memory.first_free_name(key)
        names = [gid_of(key, number) for number in range(first, first + MOST_NAMES)]
        return first + names.index(deleted_gid) + 1 if deleted_gid in names else first

    def _take_over(self, key, entry, gid):
        """An event from a round that broke has the name already: use it. False: it is a deleted one."""
        status, event = self.door.ask("GET", f"{self.events_path}/{gid}")
        if status != 200 or event.get("status") == "cancelled":
            return False
        self.memory.save_event(key, event)
        self._update(key, entry, gid, event["etag"])
        return True

    def _update(self, key, entry, gid, etag, sent=None):
        """SENT, GONE (it is deleted there) or CHANGED (there is a newer version).

        Google has no safe way to send only a part. So read the event, put our fields in, and write it if nobody was
        faster. An entry that Google refuses gives SENT too: a second look does not help."""
        path = f"{self.events_path}/{gid}"
        status, event = self.door.ask("GET", path)
        if status != 200 or event.get("status") == "cancelled":
            return GONE
        if event.get("etag") != etag:
            return CHANGED
        status, answer = self.door.ask("PUT", path, write(key, entry, self.zone, sent, event), etag=etag)
        if status == 412:
            return CHANGED
        if status == 200:
            self.memory.save_event(key, answer, sent=entry)
        elif status in (400, 403):
            self.refused += 1
        else:
            return GONE
        return SENT

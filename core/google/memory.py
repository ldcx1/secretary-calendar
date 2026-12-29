"""What the copy in Google remembers in data.db. It is beside the calendar and not a part of "undo".

The table google_state has single values. The table google_event knows for each event:
  key    the block       gid, etag   its name and its version in Google
  sent   what we sent    seen        what Google answered. No title in `sent`, or no etag: send it again
The table google_name has the number of the next free name, for a block whose events were deleted (event.py, gid_of)."""

import json
import time
import urllib.parse

from .. import clock
from ..store import new_id
from .door import Problem
from .event import read

SECONDS_OF_A_LEASE = 600
SECONDS_TO_RENEW = 60


class Busy(Problem):
    """Another program does a round now."""


class Memory:
    def __init__(self, store):
        self.store = store

    def get(self, name, default=None):
        with self.store.open() as db:
            row = db.execute("SELECT value FROM google_state WHERE key = ?", (name,)).fetchone()
        return json.loads(row["value"]) if row else default

    def put(self, **values):
        """Write some values. None removes one."""
        with self.store.open() as db:
            for name, value in values.items():
                if value is None:
                    db.execute("DELETE FROM google_state WHERE key = ?", (name,))
                else:
                    text = json.dumps(value, ensure_ascii=False)
                    db.execute("INSERT OR REPLACE INTO google_state (key, value) VALUES (?,?)", (name, text))

    @property
    def calendar_path(self):
        return f"/calendars/{urllib.parse.quote(self.get('calendar'), safe='')}"

    def pause(self, why, **more):
        """Wait for an answer of the owner. The time of the first pause stays, so there is one reminder for it."""
        old = self.get("paused") or {}
        since = old["at"] if old.get("why") == why else clock.stamp()
        self.put(paused={"why": why, "at": since, **more})

    def events(self):
        with self.store.open() as db:
            rows = [dict(row) for row in db.execute("SELECT * FROM google_event")]
        return [
            {**row, "sent": json.loads(row["sent"] or "null"), "seen": json.loads(row["seen"] or "null")}
            for row in rows
        ]

    def save_event(self, key, event, sent=None):
        """This event of Google belongs to the block `key`. Without `sent`, the version here is sent again."""
        self._write_event(key, event["id"], event["etag"], read(event), sent)

    def send_again(self, row, event):
        """The version here is sent again, over this one."""
        self._write_event(row["key"], event["id"], event["etag"], read(event), _without_title(row["sent"]))

    def refuse_change(self, row, event):
        """The same for an event that cannot be an entry here."""
        self._write_event(row["key"], event["id"], event["etag"], row["seen"], _without_title(row["sent"]))

    def make_event_again(self, row):
        """The event is not in Google any more. The next step makes a new one."""
        self._write_event(row["key"], row["gid"], None, row["seen"], None)

    def _write_event(self, key, gid, etag, seen, sent):
        seen, sent = (json.dumps(entry, ensure_ascii=False, sort_keys=True) for entry in (seen, sent))
        with self.store.open() as db:
            db.execute("DELETE FROM google_event WHERE gid = ? AND key != ?", (gid, key))
            db.execute(
                "INSERT OR REPLACE INTO google_event (key, gid, etag, sent, seen) VALUES (?,?,?,?,?)",
                (key, gid, etag, sent, seen),
            )

    def forget_event(self, key):
        with self.store.open() as db:
            db.execute("DELETE FROM google_event WHERE key = ?", (key,))

    def first_free_name(self, key):
        with self.store.open() as db:
            row = db.execute("SELECT number FROM google_name WHERE key = ?", (key,)).fetchone()
        return row["number"] if row else 0

    def set_first_free_name(self, key, number):
        with self.store.open() as db:
            db.execute("INSERT OR REPLACE INTO google_name (key, number) VALUES (?,?)", (key, number))

    def forget_calendar(self):
        """Begin with a new calendar. The answer of the owner goes last, so a round that breaks here does it again."""
        with self.store.open() as db:
            db.execute("DELETE FROM google_event")
            db.execute("DELETE FROM google_name")
        self.put(calendar=None, sync=None, others=None, deletes=None, paused=None, answer=None)


def _without_title(sent):
    """No entry is equal to this. The place and the note stay: `write` must know which ones came from here."""
    return sent and {**sent, "title": None}


class Lease:
    """Only one program at a time does a round. A program that died gives the place free after ten minutes."""

    def __init__(self, memory):
        self.memory = memory
        self.owner = new_id()
        self.taken_at = 0

    def take(self):
        with self.memory.store.open() as db:
            db.execute("BEGIN IMMEDIATE")  # nobody can take it between the look and the write
            row = db.execute("SELECT value FROM google_state WHERE key = 'lease'").fetchone()
            lease = json.loads(row["value"]) if row else None
            if lease and lease["by"] != self.owner and lease["until"] > time.time():
                db.execute("COMMIT")
                raise Busy("Another program does this now")
            text = json.dumps({"by": self.owner, "until": time.time() + SECONDS_OF_A_LEASE})
            db.execute("INSERT OR REPLACE INTO google_state (key, value) VALUES ('lease', ?)", (text,))
            db.execute("COMMIT")
        self.taken_at = time.time()

    def renew(self):
        if time.time() - self.taken_at >= SECONDS_TO_RENEW:
            self.take()

    def give_back(self):
        lease = self.memory.get("lease") or {}
        if lease.get("by") == self.owner:
            self.memory.put(lease=None)

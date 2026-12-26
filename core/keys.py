"""The keys of other programs. The text of a key is shown one time, and the data has only its hash.

A key is a row in the table "setting", and never in the list of changes: "undo" must not bring a removed key back."""

import hashlib
import hmac
import json
import secrets
from itertools import chain, count

from .clock import Wrong
from .fields import line, one_of
from .rights import RIGHTS
from .store import new_id

PREFIX = "cal_"
ROW = "key:"  # the names of the rows in the table "setting"
MOST_KEYS = 20


def make(cal, name, right):
    name = line(name, 40)
    if not name:
        raise Wrong("the key needs a name")
    one_of(right, RIGHTS, "right")
    text = PREFIX + secrets.token_urlsafe(32)
    key = {"id": new_id(), "name": name, "right": right, "made": _today(cal), "used": None}
    with cal.store.open() as db:
        db.execute("BEGIN IMMEDIATE")
        try:
            key["name"] = _name_for(db, _rows(cal), name)
            _save(db, {**key, "hash": _hash_of(text)})
            db.execute("COMMIT")
        except BaseException:
            db.execute("ROLLBACK")
            raise
    cal.store.note("you", f"New key: {key['name']} ({right})")
    return {**key, "key": text}


def _name_for(db, rows, name):
    """The changes and the proposals know a key only by its name. When they still have the ones of a removed key with
    this name, the new key gets a number: it is another program, and it does not go on with their work."""
    if len(rows) >= MOST_KEYS:
        raise Wrong(f"{MOST_KEYS} keys at most. Remove one that you do not use")
    present = [row["name"].lower() for row in rows]
    if name.lower() in present:
        raise Wrong("another key has this name")
    names = chain([name], (f"{name} {number}" for number in count(2)))
    return next(one for one in names if one.lower() not in present and not _has_work_of(db, one))


def _has_work_of(db, name):
    who = f"key:{name}"
    query = 'SELECT 1 FROM change WHERE who = ? UNION ALL SELECT 1 FROM proposal WHERE "by" = ? LIMIT 1'
    return db.execute(query, (who, who)).fetchone() is not None


def all_keys(cal):
    return [{name: value for name, value in row.items() if name != "hash"} for row in _rows(cal)]


def remove(cal, key_id):
    """Its proposals that wait close with it: nobody says yes to a program that is not trusted any more."""
    row = next((row for row in _rows(cal) if row["id"] == key_id), None)
    if not row:
        raise LookupError(key_id)
    with cal.store.open() as db:
        db.execute("DELETE FROM setting WHERE key = ?", (ROW + row["id"],))
        waiting = "UPDATE proposal SET state = 'closed' WHERE state = 'open' AND \"by\" = ?"
        db.execute(waiting, (f"key:{row['name']}",))
    cal.store.note("you", f"Key removed: {row['name']}")


def find(cal, text):
    """The key with this text, or None."""
    wanted = _hash_of(text)
    for row in _rows(cal):
        if hmac.compare_digest(row["hash"], wanted):
            _remember_use(cal, row)
            return row
    return None


def _hash_of(text):
    """One round is enough: nobody can guess 32 random bytes."""
    return hashlib.sha256(text.encode("utf-8", "replace")).hexdigest()


def _rows(cal):
    rows = [row["value"] for row in cal.store.all("setting", f"key LIKE '{ROW}%'")]
    return sorted(rows, key=lambda row: (row["made"], row["name"]))


def _save(db, row):
    db.execute("INSERT OR REPLACE INTO setting (key, value) VALUES (?, ?)", (ROW + row["id"], json.dumps(row)))


def _remember_use(cal, row):
    """The day is enough, so most requests write nothing. A key that was removed at this moment stays removed."""
    if row["used"] == _today(cal):
        return
    used = json.dumps({**row, "used": _today(cal)})
    with cal.store.open() as db:
        db.execute("UPDATE setting SET value = ? WHERE key = ?", (used, ROW + row["id"]))


def _today(cal):
    return str(cal.now().date())

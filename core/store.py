"""The data: one SQLite file. Each change keeps the rows before and after it, so it can be undone.

Write only inside `with store.change(who, title) as change:` with change.put() and change.drop(). All of it is saved,
or nothing."""

import json
import os
import sqlite3
import threading
import uuid
from contextlib import contextmanager

from . import tables
from .clock import Wrong, stamp
from .tables import IN_JSON, JSON_COLUMNS, VERSION, columns_of, key_of

PERSON = "you"  # who made a change
MOST_CHANGES = 5000  # of the person, and as many of all others together
CHANGES_BETWEEN_TWO_LOOKS = 100
LONGEST_TITLE = 200
CHANGED_SINCE = "this was changed again since. Undo the newer change first"
IS_BELOW_ITSELF = """
    WITH RECURSIVE above(id) AS (
        SELECT parent_id FROM item WHERE id = :id
        UNION SELECT item.parent_id FROM item JOIN above ON item.id = above.id
    ) SELECT 1 FROM above WHERE id = :id"""
IN_THESE = "IN (SELECT value FROM json_each(?))"  # one parameter for a list of any length, as JSON


def new_id():
    return uuid.uuid4().hex[:12]


def _to_json(value):
    return None if value is None else json.dumps(value, ensure_ascii=False, sort_keys=True)


def _from_json(text):
    return None if text is None else json.loads(text)


def _to_stored(row):
    return {column: _to_json(value) if column in IN_JSON else value for column, value in row.items()}


def _from_stored(table, row):
    values = dict(row)
    for column in JSON_COLUMNS[table]:
        values[column] = _from_json(values[column])
    return values


def _is_same(row, remembered):
    """A change from before an upgrade does not name the columns that came with the upgrade. They were empty."""
    if row is None or remembered is None:
        return row is remembered
    return row == {**dict.fromkeys(row), **remembered}


def _form_of(db):
    """The number of the form of the data. Stop when it is newer than this program: it would empty the new columns."""
    form = db.execute("PRAGMA user_version").fetchone()[0]
    if form > VERSION:
        raise Wrong(
            "this data comes from a newer version of the calendar "
            f"(form {form}, and this one knows form {VERSION}). "
            "Nothing was changed. Start this program again with the newer version"
        )
    return form


class Store:
    def __init__(self, path):
        self.path = str(path)
        self.of_this_thread = threading.local()
        tables.refuse_links(self.path)
        if not os.path.exists(self.path):
            tables.make_private_file(self.path)
        with self.open() as db:
            if _form_of(db) < VERSION:
                tables.build(db, self.path)

    def _open_change(self):
        return getattr(self.of_this_thread, "change", None)

    @contextmanager
    def open(self):
        """A connection. Inside another `open` or a change it is the same one: a read sees what the change wrote, and to
        open the file takes longer than most questions."""
        already_open = getattr(self.of_this_thread, "db", None)
        if already_open:
            yield already_open
            return
        db = sqlite3.connect(self.path, timeout=15, isolation_level=None)
        db.row_factory = sqlite3.Row
        self.of_this_thread.db = db
        self.of_this_thread.last_change = None
        try:
            yield db
        finally:
            self.of_this_thread.db = None
            db.close()

    def each(self, table, where="1", args=(), order=None):
        """The rows, one after the other: only the ones that you keep stay in the memory."""
        query = f'SELECT * FROM "{table}" WHERE {where}'
        if order:
            query += f" ORDER BY {order}"
        with self.open() as db:
            for row in db.execute(query, args):
                yield _from_stored(table, row)

    def all(self, table, where="1", args=(), order=None):
        return list(self.each(table, where, args, order))

    def get(self, table, key):
        found = self.all(table, f'"{key_of(table)}" = ?', (key,))
        return found[0] if found else None

    def setting(self, key, default=None):
        row = self.get("setting", key)
        return default if row is None else row["value"]

    @contextmanager
    def change(self, who, title):
        """One change. A change inside a change is a part of it: one step for "undo".

        `title`: the words for the list of changes, or a function that gives them when only the change knows them."""
        if self._open_change():
            yield self._open_change()
            return
        with self.open() as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                _form_of(db)  # an upgrade can come while this program runs
                change = Change(db)
                self.of_this_thread.change = change
                yield change
                change.write_down(who, title() if callable(title) else title)
                self.of_this_thread.last_change = change.id or self.of_this_thread.last_change
                db.execute("COMMIT")
            except BaseException:
                db.execute("ROLLBACK")
                raise
            finally:
                self.of_this_thread.change = None

    def last_change(self):
        """The id of the last change inside this `open`, or None when nothing changed."""
        return self.of_this_thread.last_change

    def changes(self, limit=50, who=None):
        return self._changes("? IS NULL OR who = ?", (who, who), limit)

    def changes_for_the_page(self, limit):
        """The newest of the person and the newest of all others, so each of them stays in reach."""
        found = self._changes("who = ?", (PERSON,), limit) + self._changes("who != ?", (PERSON,), limit)
        return sorted(found, key=lambda change: change["id"], reverse=True)

    def _changes(self, where, args, limit):
        columns = "id, at, who, title, undone_at, json_array_length(rows) AS rows"
        query = f"SELECT {columns} FROM change WHERE {where} ORDER BY id DESC LIMIT ?"
        with self.open() as db:
            return [dict(change) for change in db.execute(query, (*args, limit))]

    def note(self, who, title):
        """A line in the list of changes that changed nothing."""
        with self.open() as db:
            db.execute(
                "INSERT INTO change (at, who, title, rows) VALUES (?,?,?,'[]')", (stamp(), who, title[:LONGEST_TITLE])
            )

    def stored_change(self, number):
        with self.open() as db:
            found = db.execute("SELECT * FROM change WHERE id = ?", (number,)).fetchone()
        if not found:
            raise Wrong("this change is not in the list")
        return dict(found)

    def undo(self, number, who):
        """Put back the rows of one change. If one of them was changed since, nothing happens."""
        old = self.stored_change(number)
        if old["undone_at"]:
            raise Wrong("this change is undone already")
        with self.change(who, f"Undo: {old['title']}") as change:
            rows = json.loads(old["rows"])
            for table, key, before, after in reversed(rows):
                if not _is_same(change.stored(table, key), after):
                    raise Wrong(CHANGED_SINCE)
                change.write(table, key, before)
            for table, key, before, _ in rows:
                if (
                    table == "item"
                    and before is None
                    and change.all("item", "parent_id = ? AND deleted_at IS NULL", (key,))
                ):
                    raise Wrong(CHANGED_SINCE)  # a subtask that came later would stand below nothing
            change.db.execute("UPDATE change SET undone_at = ? WHERE id = ?", (stamp(), number))
        return old["title"]


class Change:
    """The open change. It sees its own writes.

    `rows` has each row that it wrote, as it was stored before and after: {(table, key): (before, after)}.
    `subtasks_done` counts the subtasks that became done with their task."""

    def __init__(self, db):
        self.db = db
        self.id = None
        self.rows = {}
        self.subtasks_done = 0

    def stored(self, table, key):
        """A row as it is stored, with the text of its JSON."""
        row = self.db.execute(f'SELECT * FROM "{table}" WHERE "{key_of(table)}" = ?', (key,)).fetchone()
        return dict(row) if row else None

    def get(self, table, key):
        row = self.stored(table, key)
        return None if row is None else _from_stored(table, row)

    def all(self, table, where="1", args=()):
        rows = self.db.execute(f'SELECT * FROM "{table}" WHERE {where}', args)
        return [_from_stored(table, row) for row in rows]

    def put(self, table, row):
        """Write the fields in `row`. The other fields stay."""
        key = row[key_of(table)]
        self.write(table, key, {**(self.stored(table, key) or {}), **_to_stored(row)})

    def drop(self, table, key):
        self.write(table, key, None)

    def write(self, table, key, row):
        """Write a row as it is stored, or remove it (None). Remember what was there before the change."""
        if (table, key) in self.rows:
            before, _ = self.rows[table, key]
        else:
            before = self.stored(table, key)
        if row is None:
            self.db.execute(f'DELETE FROM "{table}" WHERE "{key_of(table)}" = ?', (key,))
        else:
            columns = columns_of(table)
            names = ", ".join(f'"{column}"' for column in columns)
            marks = ", ".join("?" * len(columns))
            values = [row.get(column) for column in columns]
            self.db.execute(f'INSERT OR REPLACE INTO "{table}" ({names}) VALUES ({marks})', values)
        self.rows[table, key] = (before, self.stored(table, key))

    def write_down(self, who, title):
        """Add this change to the list of changes, when it changed something."""
        rows = [[table, key, before, after] for (table, key), (before, after) in self.rows.items() if before != after]
        if not rows:
            return
        self._check_parents(key for table, key, _, after in rows if table == "item" and after and after["parent_id"])
        title = title[:LONGEST_TITLE] + self._subtasks_in_words()
        self.id = self.db.execute(
            "INSERT INTO change (at, who, title, rows) VALUES (?,?,?,?)",
            (stamp(), who, title, json.dumps(rows, ensure_ascii=False)),
        ).lastrowid
        if self.id % CHANGES_BETWEEN_TWO_LOOKS == 0:
            self._forget_old_changes()

    def _forget_old_changes(self):
        """The person has a list of their own: a program that writes a lot never pushes out what a person did."""
        for is_person in (True, False):
            of_this_kind = f"(who = '{PERSON}') = {int(is_person)}"
            newest = f"SELECT id FROM change WHERE {of_this_kind} ORDER BY id DESC LIMIT {MOST_CHANGES}"
            self.db.execute(f"DELETE FROM change WHERE {of_this_kind} AND id NOT IN ({newest})")

    def _check_parents(self, item_ids):
        """An undo, or two changes at one moment, can ask for a circle. All that goes from task to task would hang."""
        for item_id in item_ids:
            if self.db.execute(IS_BELOW_ITSELF, {"id": item_id}).fetchone():
                raise Wrong("a task cannot be below itself")

    def _subtasks_in_words(self):
        if not self.subtasks_done:
            return ""
        return f", and {self.subtasks_done} subtask{'s' if self.subtasks_done > 1 else ''}"

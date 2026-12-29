"""The tables of the SQLite file: their columns, and how a file gets them."""

import contextlib
import os
import re
import sqlite3
import time

from .clock import Wrong

# The columns of each table. The first one is the key.
TABLES = {
    "folder": "id name ord",
    "list": "id name color folder_id ord agent archived google",
    "section": "id list_id name ord",
    "item": "id kind title note list_id section_id parent_id priority tags checklist place_id start end all_day tz"
    " minutes rrule after_done remind state done_at ord pinned color source work special"
    " created_by created_at updated_by updated_at deleted_at",
    "habit": "id name note color plans remind goal archived ord created_at deleted_at",
    "occ": "id owner key start end state amount patch done_at away",
    "focus": "id round owner key title start end kind note state",
    "place": "id name color ord",
    "place_week": "since days",
    "place_day": "day parts",
    "stay": "id name first last begin end week ord",
    "proposal": "id kind by title note scope lines state error created_at",
    "filter": "id name query ord",
    "setting": "key value",
}
# What talk.py, remind.py and google/ remember. It is not in the list of changes, so undo leaves it alone.
NOTES = {
    "talk": "about key agent session at",
    "sent": "key at what",
    "remind_state": "key value",
    "google_state": "key value",
    "google_name": "key number",
}
CHANGE_TABLE = (
    "CREATE TABLE IF NOT EXISTS change "
    "(id INTEGER PRIMARY KEY, at TEXT, who TEXT, title TEXT, rows TEXT, undone_at TEXT)"
)
GOOGLE_TABLE = (
    "CREATE TABLE IF NOT EXISTS google_event (key TEXT PRIMARY KEY, gid TEXT UNIQUE, etag TEXT, sent TEXT, seen TEXT)"
)
SECONDS_FOR_ANOTHER_ONE = 15
INDEXED = ("item(list_id)", "item(start)", "item(source)", "item(parent_id)", "occ(owner)", "focus(start)")
# A new column, table or meaning needs a new number. Then `build` runs one time on older data.
VERSION = 3

IN_JSON = {
    "tags",
    "checklist",
    "remind",
    "plans",
    "goal",
    "patch",
    "days",
    "parts",
    "week",
    "scope",
    "lines",
    "query",
    "value",
    "work",
    "special",
}
JSON_COLUMNS = {table: [column for column in columns.split() if column in IN_JSON] for table, columns in TABLES.items()}
NUMBERS = {"ord", "priority", "all_day", "minutes", "after_done", "pinned", "archived", "amount", "away", "number"}


def columns_of(table):
    return TABLES[table].split()


def key_of(table):
    return columns_of(table)[0]


# The list with the key "inbox" is always there. A person can give it another name.
NAME_OF_THE_DEFAULT_LIST = "Desk"
NAME_BEFORE_VERSION_3 = "Inbox"


def build(db, path):
    """Make the tables, or bring older data to this version."""
    _use_wal(db)
    db.execute("BEGIN IMMEDIATE")  # the page and an agent can come here at the same time
    if db.execute("PRAGMA user_version").fetchone()[0] == VERSION:
        db.execute("COMMIT")
        return
    has_data = db.execute("SELECT 1 FROM sqlite_master WHERE name = 'item'").fetchone()
    if has_data:
        _keep_a_copy(db, f"{path.removesuffix('.db')}-before-{VERSION}.db")
    for table, columns in {**TABLES, **NOTES}.items():
        _build_table(db, table, columns.split())
    db.execute(CHANGE_TABLE)
    db.execute(GOOGLE_TABLE)
    for column in INDEXED:
        name = re.sub("[^a-z_]", "_", column)
        db.execute(f'CREATE INDEX IF NOT EXISTS "ix_{name}" ON {column}')
    if has_data:
        _rename_the_default_list(db)
    db.execute(f"PRAGMA user_version = {VERSION}")
    db.execute("COMMIT")


def _rename_the_default_list(db):
    """A name that the person gave stays, and two lists never get the same name."""
    db.execute(
        "UPDATE list SET name = ? WHERE id = 'inbox' AND name = ? "
        "AND NOT EXISTS (SELECT 1 FROM list WHERE lower(name) = lower(?))",
        (NAME_OF_THE_DEFAULT_LIST, NAME_BEFORE_VERSION_3, NAME_OF_THE_DEFAULT_LIST),
    )


def _use_wal(db):
    """A new page sends some requests at one moment. When two of them come here, SQLite refuses one without a wait."""
    until = time.monotonic() + SECONDS_FOR_ANOTHER_ONE
    while True:
        try:
            db.execute("PRAGMA journal_mode=WAL")
            return
        except sqlite3.OperationalError:
            if time.monotonic() > until:
                raise
        time.sleep(0.01)


def make_private_file(path):
    os.close(os.open(path, os.O_CREAT | os.O_RDWR, 0o600))


def refuse_links(path):
    """Another program that can write only into this folder could lead us to a file outside of it."""
    for name in (path, f"{path}-wal", f"{path}-shm"):
        if os.path.islink(name):
            raise Wrong(f"{os.path.basename(name)} is a link. Put the file itself into the folder of the calendar")


def _for_us_alone(path, flags):
    return os.open(path, flags, 0o600)


def _keep_a_copy(db, copy_path):
    """The copy gets its name when it is complete: a program can be stopped in the middle. An older copy goes: after a
    way back to an older version, this one has the work since then too.

    The file is always a new one. Another program that can write into this folder could leave a link in its place."""
    unfinished = f"{copy_path}.part"
    with contextlib.suppress(FileNotFoundError):
        os.unlink(unfinished)
    with open(unfinished, "xb", opener=_for_us_alone) as file:
        file.write(db.serialize())
    os.replace(unfinished, copy_path)


def _build_table(db, table, columns):
    key, *others = columns
    typed = {column: f'"{column}" {"INTEGER" if column in NUMBERS else "TEXT"}' for column in others}
    all_columns = ", ".join([f'"{key}" TEXT PRIMARY KEY', *typed.values()])
    db.execute(f'CREATE TABLE IF NOT EXISTS "{table}" ({all_columns})')
    present = {row["name"] for row in db.execute(f'PRAGMA table_info("{table}")')}
    for column in others:
        if column not in present:
            db.execute(f'ALTER TABLE "{table}" ADD COLUMN {typed[column]}')

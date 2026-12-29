"""Add what is in the backup file of another task app (CSV) or in a calendar file (ICS).

A second run is safe: an entry that was imported before is found by its source, and stays as it is now."""

import re
import time
from datetime import timedelta
from itertools import chain

from . import clock, import_csv, import_ics, limits, repeat
from .clock import Wrong
from .item_fields import MOST_LEVELS
from .lists import MOST
from .store import new_id

MOST_LETTERS = 20_000_000
MOST_PROBLEMS = 200
MOST_SAMPLES = 12
SECONDS_FOR_REPEATS = 2
OUR_FEED = re.compile(r"ics:([ih]-\w+)-.*@secretary-calendar")
PLACE_IN_A_FEED = re.compile(r"ics:(?:s|p-\d{4}-\d\d-\d\d)-([0-9a-f]{12})[\d-]*@secretary-calendar")
COLORS_OF_NEW_LISTS = ("blue", "teal", "violet", "orange", "green", "pink", "cyan", "amber", "red", "gray")
FIELDS_OF_AN_ITEM = (
    "kind",
    "title",
    "note",
    "tags",
    "checklist",
    "priority",
    "start",
    "end",
    "all_day",
    "tz",
    "rrule",
    "remind",
    "state",
    "done_at",
    "source",
    "special",
)


def look(cal, data):
    """Read the file and change nothing. The answer has the new rows and what to tell the person."""
    text = data.decode("utf-8-sig", "replace") if isinstance(data, bytes) else data.lstrip("\ufeff")
    if len(text) > MOST_LETTERS:
        raise Wrong("the file is larger than 20 MB")
    is_calendar = text.lstrip().upper().startswith("BEGIN:VCALENDAR")
    reader = import_ics if is_calendar else import_csv
    entries, problems = reader.read(cal, text)
    entries, too_large = _ones_that_fit(_first_of_each_source(entries))
    problems += too_large
    problems += _cut_deep_levels(entries)
    _mark_present(cal, entries)
    _check_number(cal, entries)

    lists = {}
    for entry in entries:
        lists[entry["list"]] = lists.get(entry["list"], 0) + 1
    shown = ("title", "list", "start", "end", "state", "rrule", "present")
    return {
        "count": _count(entries),
        "lists": lists,
        "problems": problems[:MOST_PROBLEMS],
        "more_problems": len(problems[MOST_PROBLEMS:]),
        "rows": entries,
        "sample": [{name: entry.get(name) for name in shown} for entry in entries[:MOST_SAMPLES]],
    }


def _first_of_each_source(entries):
    first = {}
    for entry in entries:
        first.setdefault(entry["source"], entry)
    return list(first.values())


def _ones_that_fit(entries):
    good, problems = [], []
    for entry in entries:
        try:
            limits.check(entry)
            good.append(entry)
        except Wrong as error:
            problems.append(f"{entry['title']}: {error}. It is left out")
    return good, problems


def _cut_deep_levels(entries):
    """A task that is below too many others stands alone. This ends a circle of parents too."""
    parents = {entry["name"]: entry.get("parent") for entry in entries if entry.get("name")}
    too_deep = []
    for entry in entries:
        above = entry.get("parent")
        for _ in range(MOST_LEVELS - 1):
            above = parents.get(above)
        if above:
            too_deep.append(entry)
    for entry in too_deep:
        entry["parent"] = None
    return [
        f"{entry['title']}: it is below more than {MOST_LEVELS - 1} tasks, so it stands alone" for entry in too_deep
    ]


def _check_number(cal, entries):
    """Each view counts the days of all repeats. A file with thousands of them would make each view slow."""
    today = cal.now().date()
    ends = time.monotonic() + SECONDS_FOR_REPEATS
    for entry in entries:
        if entry.get("rrule"):
            repeat.dates(entry["rrule"], clock.to_day(entry["start"][:10]), today, today + timedelta(days=7))
        if time.monotonic() > ends:
            raise Wrong("the repeats of this file take too long to count")
    present = filter(limits.fits, cal.store.each("item", "deleted_at IS NULL AND start IS NOT NULL"))
    new = (entry for entry in entries if not entry["present"])
    if limits.most_in_a_week(chain(present, new)) > limits.MOST_FROM_OUTSIDE:
        raise Wrong(f"with this file a week of the calendar has more than {limits.MOST_FROM_OUTSIDE} entries")


def _mark_present(cal, entries):
    """What was imported before is in the calendar, and also what began here: our feed, or our copy in Google."""
    sources, own = set(), set()
    for kind in ("item", "habit"):
        for row in cal.store.all(kind):
            own.add(f"{kind[0]}-{row['id']}")
            sources.add(row.get("source"))
    own |= {row["id"] for table in ("place", "stay") for row in cal.store.all(table)}
    with cal.store.open() as db:
        sources |= {f"ics:{row['gid']}@google.com" for row in db.execute("SELECT gid FROM google_event")}
    for entry in entries:
        from_feed = OUR_FEED.fullmatch(entry["source"]) or PLACE_IN_A_FEED.fullmatch(entry["source"])
        entry["present"] = entry["source"] in sources or bool(from_feed and from_feed[1] in own)


def _count(entries):
    present = sum(entry["present"] for entry in entries)
    return {
        "total": len(entries),
        "present": present,
        "done": sum(entry["state"] != "open" for entry in entries),
        "notes": sum(entry["kind"] == "note" for entry in entries),
        "repeats": sum(bool(entry.get("rrule")) for entry in entries),
        "special": sum(entry["kind"] == "special" for entry in entries),
        "new": len(entries) - present,
    }


def run(cal, data, who):
    """Add the entries that are not there yet. All of it is one change, so one "undo" takes it back."""
    found = look(cal, data)
    new = [entry for entry in found["rows"] if not entry["present"]]
    cal.room_for("item", len(new))
    with cal.store.change(who, f"Import of {len(new)} entries") as change:
        ids = {row["source"].partition(":")[2]: row["id"] for row in change.all("item", "source IS NOT NULL")}
        for entry in new:
            entry["id"] = new_id()
            if entry.get("name"):
                ids[entry["name"]] = entry["id"]
        shelves = _Shelves(change, cal.settings()["google"]["new"])
        for number, entry in enumerate(sorted(new, key=lambda entry: entry["order"])):
            _add(change, shelves, ids, entry, number)
        shelves.check_size()
    return {"added": len(new), "present": found["count"]["present"], "problems": found["problems"], "change": change.id}


class _Shelves:
    """The folders, lists and sections by their names. One that is not there yet is made."""

    def __init__(self, change, google):
        self.change = change
        self.google = google
        self.folders = {row["name"].lower(): row["id"] for row in change.all("folder")}
        self.lists = {row["name"].lower(): row["id"] for row in change.all("list")}
        self.sections = {(row["list_id"], row["name"].lower()): row["id"] for row in change.all("section")}

    def check_size(self):
        for table, present in (("folder", self.folders), ("list", self.lists), ("section", self.sections)):
            if len(present) > MOST[table]:
                raise Wrong(f"with this file the calendar has more than {MOST[table]} {table}s")

    def folder(self, name):
        if not name:
            return None
        key = name.lower()
        if key not in self.folders:
            self.folders[key] = new_id()
            self.change.put("folder", {"id": self.folders[key], "name": name, "ord": len(self.folders)})
        return self.folders[key]

    def list(self, name, folder_id):
        key = name.lower()
        if key not in self.lists:
            self.lists[key] = new_id()
            number = len(self.lists)
            row = {
                "id": self.lists[key],
                "name": name,
                "color": COLORS_OF_NEW_LISTS[number % len(COLORS_OF_NEW_LISTS)],
                "ord": number,
                "agent": "propose",
                "google": self.google,
                "archived": 0,
                "folder_id": folder_id,
            }
            self.change.put("list", row)
        return self.lists[key]

    def section(self, name, list_id):
        key = (list_id, name.lower())
        is_real = name and name.lower() != "not sectioned"
        if is_real and key not in self.sections:
            self.sections[key] = new_id()
            row = {"id": self.sections[key], "list_id": list_id, "name": name, "ord": len(self.sections)}
            self.change.put("section", row)
        return self.sections.get(key)


def _add(change, shelves, ids, entry, number):
    folder_id = shelves.folder(entry.get("folder"))
    list_id = shelves.list(entry["list"], folder_id)
    section_id = shelves.section(entry.get("column", ""), list_id)
    parent_id = ids.get(entry.get("parent"))
    row = {
        "id": entry["id"],
        **{name: entry.get(name) for name in FIELDS_OF_AN_ITEM},
        "list_id": list_id,
        "section_id": section_id,
        "parent_id": parent_id if parent_id != entry["id"] else None,
        "ord": number,
        "after_done": 0,
        "pinned": 0,
        "created_by": "import",
        "created_at": _created_at(entry),
        "updated_by": "import",
        "updated_at": clock.stamp(),
    }
    change.put("item", row)
    for day in entry.get("gone", []):
        change.put("occ", {**_occurrence(entry, day), "state": "gone", "patch": {}})
    for day, start, end, title in entry.get("moved", []):
        patch = {} if title == entry["title"] else {"title": title}
        change.put("occ", {**_occurrence(entry, day), "state": "open", "start": start, "end": end, "patch": patch})


def _occurrence(entry, day):
    return {"id": f"{entry['id']}|{day}", "owner": f"item:{entry['id']}", "key": day}


def _created_at(entry):
    try:
        return import_csv.moment(entry.get("created", ""), "UTC").strftime("%Y-%m-%dT%H:%M:%SZ")
    except Wrong:
        return clock.stamp()

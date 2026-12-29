"""The reader for the backup file of another task app (CSV). It has tasks and notes, but no habits and no focus time.

The format comes from public descriptions by other programs, not from an official document, and it is not checked with a
file of the program itself. So the reader looks for the columns by name, and reports what it does not know."""

import csv
import io
import re
from datetime import UTC, datetime, timedelta

from . import clock, limits, repeat, special
from .clock import MINUTES_OF_A_DAY, Wrong
from .fields import body, checklist, line, tags
from .import_entry import NO_TITLE, check_size, special_day
from .item_fields import EARLIEST_REMINDER, LATEST_REMINDER, PRIORITIES
from .lists import ids_by_name

NEEDED_COLUMNS = ("List Name", "Title")
STATES = {"1": "done", "2": "done", "-1": "wont"}  # 2 is "archived"
TIME_FORMS = ("%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S.%f%z", "%Y-%m-%d %H:%M:%S")
STEP_MARK = re.compile(r"^[ \t]*([▫▪☐☑])[ \t]?", re.M)
DONE_MARKS = "▪☑"
REMINDER = re.compile(r"(-?)P(?:(\d{1,9})D)?(?:T(?:(\d{1,9})H)?(?:(\d{1,9})M)?(?:(\d{1,9})S)?)?")
UNKNOWN_IN_A_RULE = re.compile(r"(TT_|X-|ERULE)")


def read(cal, text):
    """The entries of the file, and the problems in words for the person."""
    reader = _Reader(cal)
    return reader.entries(text), reader.problems


class _Reader:
    def __init__(self, cal):
        self.cal = cal
        self.zone = cal.zone
        self.lists = ids_by_name(cal.store.all("list"))
        self.default_list = cal.store.get("list", "inbox")["name"]
        self.problems = []

    def entries(self, text):
        found = {}
        for number, row in enumerate(_rows(text), 1):
            title = line(row.get("Title")) or NO_TITLE
            name = line(row.get("taskId"), 60)
            source = _source(row, title, name)
            if source in found and name:
                self._tell(title, f"the number {name} is in the file two times. The second one is left out")
                continue
            if source in found:
                source += f"/{number}"
            found[source] = {"title": title, "name": name, "source": source, **self._fields(row, title)}
        return list(found.values())

    def _tell(self, title, problem):
        self.problems.append(f"{title}: {problem}")

    def _fields(self, row, title):
        zone = self._zone_of(row, title)
        entry = {
            "kind": "note" if _text(row, "Kind").upper() == "NOTE" else "task",
            "tz": zone,
            "tags": tags(re.split(r"[,\n]", row.get("Tags", ""))),
            "all_day": 0,
            "state": STATES.get(_text(row, "Status"), "open"),
            "priority": _priority(row),
            "remind": reminders(row.get("Reminder")) or None,
            "created": row.get("Created Time", ""),
            "parent": line(row.get("parentId"), 60),
            "order": _order(row),
            "list": self._list_of(row),
            "folder": line(row.get("Folder Name"), 80),
            "column": line(row.get("Column Name"), 80),
            **_note_and_steps(row),
        }
        try:
            entry.update(self._times(row, zone))
        except Wrong as error:
            self._tell(title, f"{error}. It has no day now")

        start = entry.get("start")
        rule = _text(row, "Repeat")
        if entry["state"] != "open":
            entry["done_at"] = self._done_at(row, start)
        elif start and rule:
            entry.update(self._repeat(rule, title, entry["note"]))
        kind = _text(row, "Kind").lower()
        if start and kind in special.TYPES:
            entry.update(special_day(self.cal, title, kind, start, self.problems))
        return entry

    def _list_of(self, row):
        name = line(row.get("List Name"), 80)
        is_default = not name or self.lists.get(name.lower()) == "inbox"
        return self.default_list if is_default else name

    def _zone_of(self, row, title):
        zone = _text(row, "Timezone") or self.zone
        try:
            clock.zone(zone)
        except Wrong:
            self._tell(title, f"unknown time zone {line(zone, 40)}, so it uses {self.zone}")
            return self.zone
        return zone

    def _times(self, row, zone):
        """The start and the end. A task without a length that makes sense gets the usual one of its list."""
        first = _text(row, "Start Date") or _text(row, "Due Date")
        if not first:
            return {}
        begin = moment(first, zone)
        due = moment(row["Due Date"], zone) if _text(row, "Due Date") else begin
        if _text(row, "Is All Day").lower() in ("true", "1", "y", "yes"):
            end = max(due.date(), begin.date() + timedelta(days=1))
            days = {"start": str(begin.date()), "end": str(end), "all_day": 1}
            limits.check(days)
            return days
        length = due - begin
        if not timedelta(0) < length <= limits.LONGEST_HOURS:
            list_id = self.lists.get(self._list_of(row).lower())
            length = timedelta(minutes=self.cal.usual(list_id))
        return {"start": clock.wall(begin), "end": clock.wall(begin + length)}

    def _done_at(self, row, start):
        try:
            return clock.wall(moment(row.get("Completed Time", ""), self.zone))
        except Wrong:
            return start or clock.wall(self.cal.now())

    def _repeat(self, rule, title, note):
        parts = rule.upper().removeprefix("RRULE:").split(";")
        known = ";".join(part for part in parts if not UNKNOWN_IN_A_RULE.match(part))
        try:
            return {"rrule": repeat.write(repeat.read(known))}
        except Wrong as error:
            self._tell(title, f"{error}. The task is there one time, and the rule is in its note")
            return {"note": f"{note}\n\nRepeat, as the backup says it: {line(rule, 200)}".strip()}


def _rows(text):
    """The rows of the file as dicts. The lines before the header (date, version, status) are skipped."""
    csv.field_size_limit(10_000_000)
    reader = csv.reader(io.StringIO(text, newline=""))
    try:
        for cells in reader:
            header = [cell.strip().lstrip("\ufeff") for cell in cells]
            if all(column in header for column in NEEDED_COLUMNS):
                return _dicts(header, reader)
    except csv.Error as error:
        raise Wrong(f"the file cannot be read: {error}") from None
    raise Wrong('this is not a backup that can be read: no line has the columns "List Name" and "Title"')


def _dicts(header, reader):
    found = []
    for row in reader:
        if any(cell.strip() for cell in row):
            found.append(dict(zip(header, row, strict=False)))
            check_size(len(found))
    return found


def _text(row, column):
    return row.get(column, "").strip()


def _source(row, title, name):
    """What finds the task again in a second run: its number, or else all that is known about it."""
    if name:
        return f"backup:{name}"
    when = _text(row, "Start Date") or _text(row, "Due Date")
    return f"backup:{line(row.get('List Name'), 80)}/{title}/{when}/{line(row.get('Created Time'), 40)}"


def _note_and_steps(row):
    """The steps of a checklist stand in its text, each one behind a mark."""
    text = body(row.get("Content"))
    is_marked = _text(row, "Is Check list").upper() in ("Y", "TRUE", "1")
    if not is_marked and _text(row, "Kind").upper() != "CHECKLIST":
        return {"note": text}
    note, *parts = STEP_MARK.split(text)
    steps = [
        {"text": " ".join(step.split()), "done": mark in DONE_MARKS}
        for mark, step in zip(parts[0::2], parts[1::2], strict=True)
    ]
    return {"note": note.strip(), "checklist": checklist(steps)}


def _priority(row):
    written = re.sub(r"\D", "", row.get("Priority", ""))
    return next((priority for priority in PRIORITIES if str(priority) == written), 0)


def _order(row):
    try:
        return int(float(row.get("Order") or 0))
    except (ValueError, OverflowError):  # "inf" is a number too
        return 0


def reminders(text):
    """Minutes before the start. Below zero is after it: -540 is 09:00 for a task without an hour."""
    found = set()
    for part in re.split(r"[,\n;]", text or ""):
        length = REMINDER.fullmatch(part.strip().upper().removeprefix("TRIGGER:"))
        if length and any(length.groups()[1:]):
            days, hours, minutes = (int(length[group] or 0) for group in (2, 3, 4))
            total = days * MINUTES_OF_A_DAY + hours * 60 + minutes
            is_before = length[1] == "-"
            found.add(total if is_before else -total)
    return sorted(minutes for minutes in found if LATEST_REMINDER <= minutes <= EARLIEST_REMINDER)


def moment(text, zone):
    """ "2022-10-09T15:09:48+0000" on the wall of a zone."""
    for form in TIME_FORMS:
        try:
            found = datetime.strptime(text.strip(), form)
        except ValueError:
            continue
        if not found.tzinfo:
            found = found.replace(tzinfo=UTC)
        try:
            return clock.to_wall(clock.wall(found.astimezone(clock.zone(zone))))
        except OverflowError:  # the last hour of the year 9999 has no hour in the east
            break
    raise Wrong(f"not a time: {line(text, 40)}")

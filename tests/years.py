"""Three years of an invented person: about 10,000 tasks and events, 40 lists, habits with a mark on each day, and a
full list of changes. It is the same each time. To look at it in the page:

  python3 -m tests.years /tmp/years && python3 -m core.serve --data /tmp/years --no-login"""

import json
import pathlib
import random
import sys
from datetime import timedelta

from core import clock, tables
from core.calendar import Calendar
from core.store import MOST_CHANGES

DAYS_BACK = 3 * 365
DAYS_AHEAD = 90
LISTS = 40
VERBS = ("Write", "Check", "Send", "Repair", "Order", "Read", "Clean", "Compare", "Draw", "Prepare")
THINGS = ("the offer", "the shelf", "the map", "the invoice", "the texts", "the lamp", "the photos", "the report")
MEETINGS = ("Meeting", "Workshop", "Lunch", "Call", "Concert")
NOTE = "Bring the printed plans. Ask for the second key, and look at the numbers of last month. " * 3
WEEKLY = "FREQ=WEEKLY;BYDAY={}"
REPEATS = ("FREQ=DAILY", WEEKLY.format("MO,TU,WE,TH,FR"), WEEKLY.format("TU"), WEEKLY.format("MO,TH"), "FREQ=MONTHLY")
HOURS_OF_HABITS = ("06:45", "07:30", "12:15", "17:30", "18:30", "20:00", "21:00", "21:45")
DAY_OF_WORK = [["00:00", 0], ["08:30", 1], ["17:00", 0]]


def _stored(row):
    """An item as the table has it."""
    return {
        name: json.dumps(value, ensure_ascii=False) if name in tables.IN_JSON and value is not None else value
        for name, value in row.items()
    }


class Years:
    def __init__(self, cal):
        self.cal = cal
        self.dice = random.Random(7)
        self.today = cal.now().date()
        self.first_day = self.today - timedelta(days=DAYS_BACK)
        self.rows = {table: [] for table in ("item", "occ", "focus", "place_day", "stay", "change")}
        self.numbers = 0
        self.lists = []
        self.places = []
        self.habits = []

    def fill(self):
        self._add_frame()
        for day in clock.days(self.first_day, self.today + timedelta(days=DAYS_AHEAD)):
            self._add_day(day)
        self._add_repeats()
        self._add_things_without_a_day()
        self._add_special_days()
        self._add_stays()
        self._add_changes()
        self._write()

    def _new_id(self):
        self.numbers += 1
        return f"y{self.numbers:011}"

    def _add_frame(self):
        """The lists, places and habits go through the calendar, as a person makes them."""
        colors = ("violet", "orange", "teal", "cyan", "pink", "blue")
        for number in range(LISTS):
            fields = {"name": f"List {number + 1}", "color": colors[number % len(colors)]}
            self.lists.append(self.cal.put_simple("list", fields, "you")["id"])
        for name, color in (("Home", "green"), ("Office", "blue"), ("Client", "orange")):
            self.places.append(self.cal.put_simple("place", {"name": name, "color": color}, "you")["id"])
        week = [self._parts(DAY_OF_WORK)] * 5 + [self._parts([["00:00", 0]])] * 2
        self.cal.set_week(week, str(self.first_day), "you")
        for number, time in enumerate(HOURS_OF_HABITS):
            has_fixed_days = number % 4 != 3
            goal = {"kind": "days", "days": list(range(7))} if has_fixed_days else {"kind": "times", "n": 3}
            habit = {"name": f"Habit {number + 1}", "since": str(self.first_day), "minutes": 30, "goal": goal}
            if has_fixed_days:
                habit["time"] = time
            self.habits.append((self.cal.put_habit(habit, "you")["id"], time, has_fixed_days))

    def _parts(self, parts):
        return [[begin, self.places[number]] for begin, number in parts]

    def _item(self, title, day=None, at=None, minutes=30, **more):
        start = end = None
        if day and at:
            begin = clock.to_wall(f"{day}T{at}")
            start, end = clock.wall(begin), clock.wall(begin + timedelta(minutes=minutes))
        elif day:
            start, end = str(day), str(day + timedelta(days=1))
        born = min(day or self.today, self.today) - timedelta(days=self.dice.randrange(20))
        row = {
            "id": self._new_id(),
            "kind": "task",
            "title": title,
            "note": NOTE if self.dice.random() < 0.2 else "",
            "list_id": self.dice.choice(self.lists),
            "priority": self.dice.choice((0, 0, 0, 1, 3, 5)),
            "tags": self.dice.choice(([], [], ["mail"], ["shop", "phone"])),
            "checklist": self._steps() if self.dice.random() < 0.1 else None,
            "start": start,
            "end": end,
            "all_day": int(bool(day) and not at),
            "tz": self.cal.zone,
            "minutes": minutes,
            "state": "open",
            "ord": 0,
            "created_by": "you",
            "created_at": f"{born}T06:00:00Z",
            "updated_by": "you",
            "updated_at": f"{born}T06:00:00Z",
            **more,
        }
        self.rows["item"].append(row)
        return row

    def _steps(self):
        return [{"id": str(number), "text": f"Step {number}", "done": number < 3} for number in range(1, 6)]

    def _title(self):
        return f"{self.dice.choice(VERBS)} {self.dice.choice(THINGS)} {self.dice.randrange(100)}"

    def _time(self):
        return f"{self.dice.randrange(8, 20):02}:{self.dice.randrange(0, 60, 5):02}"

    def _closed(self, day, at):
        is_done = day < self.today and self.dice.random() < 0.95
        return {"state": "done", "done_at": f"{day}T{at}"} if is_done else {}

    def _add_day(self, day):
        dice = self.dice
        is_past = day < self.today
        for _ in range(dice.choice((5, 6, 6, 7)) if is_past else 2):
            at = self._time()
            task = self._item(self._title(), day, at if dice.random() < 0.8 else None, **self._closed(day, at))
            if dice.random() < 0.08:
                self._item(self._title(), parent_id=task["id"], **self._closed(day, at))
            if is_past and task["state"] == "done" and dice.random() < 0.4:
                self._add_focus(day, at, f"item:{task['id']}", task["title"])
        for _ in range(dice.choice((1, 1, 2))):
            place = dice.choice((None, None, *self.places))
            self._item(dice.choice(MEETINGS), day, self._time(), 60, kind="event", place_id=place)
        if is_past:
            self._add_marks(day)
        if dice.random() < 0.15:
            parts = json.dumps(self._parts([["00:00", dice.randrange(3)]]))
            self.rows["place_day"].append({"day": str(day), "parts": parts})

    def _add_focus(self, day, at, owner, title):
        key = self._new_id()
        end = clock.wall(clock.to_wall(f"{day}T{at}") + timedelta(minutes=self.dice.randrange(15, 70)))
        row = {"id": key, "round": key, "owner": owner, "title": title, "start": f"{day}T{at}", "end": end}
        self.rows["focus"].append({**row, "kind": "stopwatch", "note": "", "state": "done"})

    def _add_marks(self, day):
        for habit, time, has_fixed_days in self.habits:
            if has_fixed_days or self.dice.random() < 0.5:
                key = str(day) if has_fixed_days else f"{day}~{self.dice.randrange(16**4):04x}"
                self._add_occurrence(f"habit:{habit}", key, day, time, self.dice.choice(("done", "done", "skipped")))

    def _add_occurrence(self, owner, key, day, time, state):
        end = clock.wall(clock.to_wall(f"{day}T{time}") + timedelta(minutes=30))
        row = {"id": f"{owner.partition(':')[2]}|{key}", "owner": owner, "key": key, "state": state}
        self.rows["occ"].append({**row, "start": f"{day}T{time}", "end": end, "done_at": f"{day}T{time}"})

    def _add_repeats(self):
        for number in range(40):
            first = self.first_day + timedelta(days=number * 5)
            kind = "event" if number % 2 else "task"
            row = self._item(f"Repeat {number + 1}", first, self._time(), kind=kind, rrule=REPEATS[number % 5])
            is_marked = kind == "task" and number % 5 != 4
            for day in clock.days(first, self.today) if is_marked else ():
                if self.dice.random() < 0.3:
                    self._add_occurrence(f"item:{row['id']}", str(day), day, row["start"][11:], "done")

    def _add_things_without_a_day(self):
        for _ in range(500):
            self._item(self._title())
        for number in range(300):
            self._item(f"Note {number + 1}", kind="note", note=NOTE)

    def _add_special_days(self):
        for number in range(60):
            day = self.today + timedelta(days=number * 6)
            details = {"type": "birthday", "icon": "🎂", "month": day.month, "day": day.day, "leap": "after"}
            details["year"] = 1950 + number
            first = day.replace(year=1950 + number, day=min(day.day, 28))
            self._item(f"Person {number + 1}", first, kind="special", special=details, minutes=None)

    def _add_stays(self):
        """Each three weeks a trip of some days, and in each spring three months with other hours."""
        trip = [self._parts([["00:00", 2]])] * 7
        late = [self._parts([["00:00", 0], ["11:00", 1], ["19:00", 0]])] * 5 + [None] * 2
        first_days = clock.days(self.first_day, self.today + timedelta(days=DAYS_AHEAD))
        for number, first in enumerate(day for day in first_days if (day - self.first_day).days % 21 == 0):
            self._add_stay(first, 3 + number % 9, trip)
            if first.month == 3 and first.day <= 21:
                self._add_stay(first, 90, late)

    def _add_stay(self, first, days, week):
        row = {"id": self._new_id(), "name": "", "first": str(first), "last": str(first + timedelta(days=days - 1))}
        self.rows["stay"].append({**row, "week": json.dumps(week), "ord": len(self.rows["stay"])})

    def _add_changes(self):
        """The list of changes is full: each one moved or closed one item."""
        for number, item in enumerate(self.dice.choices(self.rows["item"], k=MOST_CHANGES), 1):
            after = dict.fromkeys(tables.columns_of("item")) | _stored(item)
            before = {**after, "state": "open", "done_at": None}
            rows = json.dumps([["item", item["id"], before, after]], ensure_ascii=False)
            change = {"id": number, "at": item["updated_at"], "who": "you", "title": f"Done: {item['title']}"}
            self.rows["change"].append({**change, "rows": rows})

    def _write(self):
        with self.cal.store.open() as db:
            db.execute("BEGIN")
            db.execute("DELETE FROM change")
            for table, rows in self.rows.items():
                for row in rows:
                    values = _stored(row) if table == "item" else row
                    columns = ", ".join(f'"{name}"' for name in values)
                    marks = ", ".join("?" * len(values))
                    db.execute(f'INSERT INTO "{table}" ({columns}) VALUES ({marks})', tuple(values.values()))
            db.execute("COMMIT")


def fill(cal):
    Years(cal).fill()


if __name__ == "__main__":
    folder = pathlib.Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    calendar = Calendar(folder / "data.db", zone="Europe/Athens")
    if calendar.store.all("item", "1 LIMIT 1"):
        sys.exit("This calendar is not empty: nothing was changed.")
    fill(calendar)
    print(f"{len(calendar.store.all('item'))} things are in {folder}")

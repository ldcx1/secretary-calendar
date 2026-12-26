"""The 14 weeks before this one in the sample: what was done, planned, moved and measured. All of it is invented, and
the same each time. It has some patterns that the page "Numbers" can find:

Focus is mostly in the morning, and the rounds there are longer. A task of "Clients" takes longer than its plan. "Run"
works in the morning and not in the evening. On a day with much in the plan, less of it gets done. At the studio more
gets done. A task without a day waits longer."""

import json
import random
from datetime import timedelta
from itertools import pairwise
from typing import NamedTuple

from . import clock
from .store import new_id

WEEKS = 14
MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY, SATURDAY, SUNDAY = range(7)

TITLES = {
    "Atelier": (
        "Sketch the cover",
        "Mix the greens",
        "Cut the frames",
        "Draw the map",
        "Prime the canvas",
        "Test the new ink",
        "Choose the papers",
        "Print the test sheet",
        "Letter the sign",
        "Sort the negatives",
    ),
    "Clients": (
        "Answer the questions of the bakery",
        "Correct the texts for the bakery",
        "Write the offer for the museum",
        "Check the invoice of the museum",
        "Prepare the call with the bakery",
        "Send the files to the museum",
        "Compare the prices of paper",
    ),
    "House": (
        "Repair the shelf",
        "Wash the curtains",
        "Buy light bulbs",
        "Clean the balcony",
        "Sort the papers",
        "Clean the kettle",
        "Mend the jacket",
    ),
    "Travel": ("Compare the trains to Porto", "Look for a room in Porto", "Read about the coast"),
}
EVENTS = ("Workshop at the museum", "Day at the fair", "Meeting with the bakery")


class Slot(NamedTuple):
    """A task in the plan of a day. `measured`: the minutes that the focus timer can show. None in it: not measured."""

    where: str
    time: str
    minutes: int
    measured: tuple | range | None = None


LONG_ROUND = range(50, 73)
SHORT_ROUND = (None, 22, 28)
ATELIER_DAY = (
    Slot("Atelier", "09:20", 60, LONG_ROUND),
    Slot("Clients", "11:30", 30, range(50, 65)),
    Slot("Clients", "14:00", 30, range(33, 47)),
    Slot("Atelier", "15:00", 45, SHORT_ROUND),
)
HOME_DAY = (Slot("Atelier", "09:30", 60, LONG_ROUND), Slot("House", "17:45", 30))
FULL_DAY = (
    Slot("Clients", "15:00", 30, range(33, 47)),
    Slot("Clients", "16:00", 30, range(33, 47)),
    Slot("Atelier", "17:00", 60, SHORT_ROUND),
    Slot("House", "19:15", 45),
    Slot("House", "20:15", 30),
)
PLANS = {
    MONDAY: ATELIER_DAY,
    TUESDAY: HOME_DAY,
    WEDNESDAY: ATELIER_DAY,
    FRIDAY: HOME_DAY,
    SATURDAY: (Slot("House", "11:00", 45, (None, 42, 48)),),
    SUNDAY: (),
}
LATE_STARTS = (-5, 0, 5, 10, 10, 15, 20, 25)  # minutes after the plan

# Open tasks that moved some times: the first day, counted from this Monday, and the days from there to each new day.
MOVED_TASKS = {"Call the printer": (-13, (4, 9, 13, 16)), "Order paint samples": (-5, (2, 5, 9))}
DAYS_OF_WAITING = {
    "Sort the photos of the summer": 97,
    "Fix the kitchen lamp": 61,
    "Read the report about recycled ink": 33,
    "Book the train to Porto": 12,
    "website stuff for the bakery, texts and pictures and the form that is broken": 5,
}


def fill(cal, who, lists, habits, monday):
    """Write the weeks before `monday`, the first day of this week."""
    past = Past(cal, who, lists, habits)
    for weeks_ago in range(WEEKS, 0, -1):
        for weekday in range(7):
            past.add_day(monday - timedelta(weeks=weeks_ago) + timedelta(days=weekday), weeks_ago)
    past.forget_what_is_not_over()
    past.move_open_tasks(monday)
    past.write_moves()
    past.write_rows()


def _stamp(day, hour=8):
    return f"{day}T{hour:02}:12:00Z"


def _is_full(weekday, weeks_ago):
    """Each Thursday, each second Friday and each third Monday."""
    if weekday == FRIDAY:
        return weeks_ago % 2 == 0
    if weekday == MONDAY:
        return weeks_ago % 3 == 0
    return weekday == THURSDAY


def _has_run(weekday, weeks_ago):
    """Three times a week, on days of work and on the weekend."""
    if weekday == THURSDAY:
        return weeks_ago % 2 != 0
    if weekday == SATURDAY:
        return weeks_ago % 3 != 0
    if weekday == SUNDAY:
        return weeks_ago % 3 == 0
    return weekday == TUESDAY


class Past:
    """The rows of the past weeks. The order of the calls of `dice` decides all of it."""

    def __init__(self, cal, who, lists, habits):
        self.cal = cal
        self.who = who
        self.lists = lists
        self.habits = habits
        self.dice = random.Random(28)
        self.items = []
        self.occurrences = []
        self.focus = []
        self.moves = []  # (stamp, item, from day, to day)

    def add_day(self, day, weeks_ago):
        weekday = day.weekday()
        self.add_habits(day, weekday, weeks_ago)
        is_full = _is_full(weekday, weeks_ago)
        for slot in FULL_DAY if is_full else PLANS[weekday]:
            self.add_slot(slot, day, share_done=0.15 if is_full else 0.94, can_move=weeks_ago > 1 or day.weekday() < 4)
        if is_full:
            self.add_event(day)
        if weekday in (MONDAY, WEDNESDAY) and self.dice.random() < 0.6:
            self.add_task_without_day(day)

    def add_habits(self, day, weekday, weeks_ago):
        dice = self.dice
        chance = dice.random()
        if weekday <= FRIDAY:
            state = "done"
            if chance < 0.14:
                state = "skipped" if chance < 0.05 else "open"
            self.add_habit("Write the novel", day, "07:45", 90, state, measured=dice.randint(55, 85))
        if weekday in (MONDAY, WEDNESDAY, FRIDAY, SUNDAY):
            self.add_habit("Learn Spanish", day, "20:30", 30, self.done_or_open(0.78))
        if weekday in (TUESDAY, FRIDAY) and weeks_ago % 5:
            state = self.done_or_open(0.85)
            self.add_habit("Piano", day, "16:30", 60, state, measured=dice.choice((0, 24, 26, 31)), is_new=True)
        if _has_run(weekday, weeks_ago):
            self.add_run(day, weekday, weeks_ago)

    def add_run(self, day, weekday, weeks_ago):
        """Half of the runs are early, and most of them get done. Of the runs in the evening few get done."""
        is_odd_week = weeks_ago % 2 == 1
        is_early = is_odd_week == (weekday in (TUESDAY, SATURDAY))
        if is_early:
            time = "06:45" if weekday <= FRIDAY else "09:00"
            share_done = 0.92
        else:
            time = "18:15"
            share_done = 0.3 if is_odd_week else 0
        self.add_habit("Run", day, time, 45, self.done_or_open(share_done), is_new=True)

    def done_or_open(self, share_done):
        return "done" if self.dice.random() < share_done else "open"

    def add_habit(self, name, day, time, minutes, state, measured=None, is_new=False):
        """is_new: a habit without fixed days, so this day needs its hour also when it is not done."""
        owner = f"habit:{self.habits[name]}"
        key = f"{day}~{new_id()[:4]}" if is_new else str(day)
        start = clock.to_wall(f"{day}T{time}")
        end = clock.wall(start + timedelta(minutes=minutes))
        has_hour = is_new or state == "done"
        self.occurrences.append(
            {
                "id": f"{self.habits[name]}|{key}",
                "owner": owner,
                "key": key,
                "start": clock.wall(start) if has_hour else None,
                "end": end if has_hour else None,
                "state": state,
                "done_at": end if state == "done" else None,
            }
        )
        if measured and state == "done":
            self.add_focus(owner, name, start + timedelta(minutes=5), measured, key)

    def add_focus(self, owner, title, start, minutes, key=None):
        self.focus.append(
            {
                "id": new_id(),
                "round": new_id(),
                "owner": owner,
                "key": key,
                "title": title,
                "start": clock.wall(start),
                "end": clock.wall(start + timedelta(minutes=minutes)),
                "kind": "stopwatch",
                "note": "",
                "state": "done",
            }
        )

    def add_slot(self, slot, day, share_done, can_move):
        dice = self.dice
        measured = dice.choice(slot.measured) if slot.measured else None
        late = dice.choice(LATE_STARTS) if measured else 0
        if dice.random() < share_done:
            self.add_task(slot, day, measured, late)
        elif can_move:
            later = day + timedelta(days=dice.choice((1, 2, 3, 5)))
            time = dice.choice(("12:30", "13:15", "18:45"))
            item = self.add_task(slot._replace(time=time), later, first_day=day)
            self.moves.append((_stamp(day, 17), item, str(day), str(later)))

    def add_task(self, slot, day, measured=None, late=0, first_day=None):
        """A finished task. first_day: where it stood before it went to a later day."""
        id_ = new_id()
        start = clock.to_wall(f"{day}T{slot.time}")
        begin = start + timedelta(minutes=late)
        written_down = (first_day or day) - timedelta(days=self.dice.randint(1, 5))
        item = self.add_item(
            id_,
            title=self.dice.choice(TITLES[slot.where]),
            list_id=self.lists[slot.where],
            minutes=slot.minutes,
            state="done",
            done_at=clock.wall(begin + timedelta(minutes=measured or slot.minutes)),
            start=clock.wall(start),
            end=clock.wall(start + timedelta(minutes=slot.minutes)),
            created_at=_stamp(written_down),
            updated_at=_stamp(day),
        )
        if measured:
            self.add_focus(f"item:{id_}", item["title"], begin, measured)
        return item

    def add_task_without_day(self, day):
        """A finished task that had no day. It waited for a long time."""
        where = self.dice.choice(("House", "Travel", "Atelier"))
        waited = self.dice.randint(9, 34)
        done_at = clock.wall(clock.at(day, 11 * 60 + self.dice.randrange(300)))
        self.add_item(
            new_id(),
            title=self.dice.choice(TITLES[where]),
            list_id=self.lists[where],
            minutes=30,
            state="done",
            done_at=done_at,
            created_at=_stamp(day - timedelta(days=waited)),
            updated_at=_stamp(day),
        )

    def add_event(self, day):
        self.add_item(
            new_id(),
            kind="event",
            title=self.dice.choice(EVENTS),
            list_id=self.lists["Clients"],
            start=f"{day}T10:00",
            end=f"{day}T13:30",
            created_at=_stamp(day - timedelta(days=9)),
            updated_at=_stamp(day),
        )

    def add_item(self, id_, **fields):
        item = {
            "id": id_,
            "kind": "task",
            "title": "",
            "note": "",
            "list_id": None,
            "priority": 0,
            "tags": [],
            "all_day": 0,
            "minutes": None,
            "state": "open",
            "done_at": None,
            "ord": 0,
            "tz": self.cal.zone,
            "start": None,
            "end": None,
            "created_by": self.who,
            "created_at": None,
            "updated_by": self.who,
            "updated_at": None,
        }
        item.update(fields)
        self.items.append(item)
        return item

    def forget_what_is_not_over(self):
        """A task that went to a later day can end after this moment."""
        now = clock.wall(self.cal.now())
        self.items = [item for item in self.items if (item["done_at"] or "") <= now]
        self.focus = [round_ for round_ in self.focus if round_["end"] <= now]
        kept = {item["id"] for item in self.items}
        self.moves = [move for move in self.moves if move[1]["id"] in kept]

    def move_open_tasks(self, monday):
        for title, (first_day, days_after) in MOVED_TASKS.items():
            item = self.cal.store.all("item", "title = ?", (title,))[0]
            begin = monday + timedelta(days=first_day)
            days = [begin + timedelta(days=after) for after in (0, *days_after)]
            self.moves += [(_stamp(old, 6), item, str(old), str(new)) for old, new in pairwise(days)]

    def write_moves(self):
        """Each move is a change of its own in the list of changes, at its own time."""
        with self.cal.store.open() as db:
            db.execute("BEGIN IMMEDIATE")
            for at, item, old_day, new_day in sorted(self.moves, key=lambda move: move[0]):
                hour = (item["start"] or "")[10:]
                old, new = (
                    {**item, "state": "open", "done_at": None, "start": day + hour, "end": day + hour}
                    for day in (old_day, new_day)
                )
                rows = json.dumps([["item", item["id"], old, new]], ensure_ascii=False)
                db.execute(
                    "INSERT INTO change (at, who, title, rows) VALUES (?,?,?,?)",
                    (at, self.who, f"Change: {item['title']}", rows),
                )
            db.execute("COMMIT")

    def write_rows(self):
        today = self.cal.now().date()
        with self.cal.store.change(self.who, "Sample: the weeks before") as change:
            for table, rows in (("item", self.items), ("occ", self.occurrences), ("focus", self.focus)):
                for row in rows:
                    change.put(table, row)
            for day in change.all("occ", "owner LIKE 'item:%' AND state = 'done'"):
                change.put("occ", {"id": day["id"], "done_at": f"{day['key']}T18:20"})
            for title, days in DAYS_OF_WAITING.items():
                for item in change.all("item", "title = ?", (title,)):
                    change.put("item", {"id": item["id"], "created_at": _stamp(today - timedelta(days=days))})

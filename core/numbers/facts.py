"""What the page "Numbers" knows: the data of the calendar, read one time for all its parts."""

import json
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from functools import cached_property
from itertools import pairwise

from .. import clock
from ..fields import PARTS
from .minutes import FOCUS, Span, is_by_agent, planned_and_real, without_overlap
from .moves import read_moves
from .words import duration

PATTERN_WEEKS = 12  # how far a pattern and "Where the time went" look back
YEAR_WEEKS = 52
ZERO = datetime(2000, 1, 1)


def part_of_day(start):
    minute = clock.minutes_of(start.partition("T")[2][:5])
    return next(name for name in ("morning", "afternoon", "evening") if PARTS[name][0] <= minute < PARTS[name][1])


def is_weekend(day):
    return clock.to_day(day).weekday() > 4


def day_of(block):
    """A habit without an hour has only the day in its key."""
    return (block["start"] or block["key"])[:10]


def merge_rounds(stretches):
    """The stretches between two pauses are one round, with the `minutes` of all of them."""
    rounds = {}
    for stretch in stretches:
        whole = rounds.setdefault(stretch["round"] or stretch["id"], {**stretch, "minutes": 0})
        whole["minutes"] += stretch["end_utc"] - stretch["start_utc"]
        whole["end"] = stretch["end"]
    return list(rounds.values())


class Facts:
    """A thing (a task, an event, a habit, a focus round) belongs to a `group`: "list:3f2a", "habit:91bc" or "none".

    done: what was done in the last year, {owner, key, title, group, at, kind}. `at` is a time, or only a day.
    done_at: {(owner, key): at}, also of a subtask that was closed with its task.
    focus: the measured time of the last year, one stretch for each time between two pauses.
    focus_pieces: the same time without overlap.
    blocks: what stands in the calendar in the weeks of a pattern and in the next days."""

    def __init__(self, cal):
        self.cal = cal
        self.now = cal.now()
        self.settings = cal.settings()
        self.zone = clock.zone(cal.zone)
        self.day_start = clock.minutes_of(self.settings["day_start"])
        self.day_end = clock.minutes_of(self.settings["day_end"]) or clock.MINUTES_OF_A_DAY
        self.wants = []
        self._utc_offsets = {}
        self._spans = None
        self._set_periods()

        self.lists = {row["id"]: row for row in cal.store.all("list")}
        self.habits = {row["id"]: row for row in cal.store.all("habit")}
        self.place_rows = {row["id"]: row for row in cal.store.all("place")}
        self.places = cal.places(self.read_from, self.read_to)
        self.items = self._read_items()
        self.done = []
        self.done_at = {}
        self._read_done()
        self.focus = self._read_focus()
        self.focus_pieces = without_overlap(
            [Span(stretch["start_utc"], stretch["end_utc"], FOCUS, stretch) for stretch in self.focus]
        )
        self.blocks = self._read_blocks()
        days = [thing["at"][:10] for thing in self.done] + [stretch["start"][:10] for stretch in self.focus]
        self.first_day = min(days, default=None)

    def _set_periods(self):
        self.today = self.now.date()
        self.week = clock.monday(self.today, self.settings["first_day"])
        self.week_end = self.week + timedelta(days=7)
        self.weeks = [self.week - timedelta(weeks=back) for back in reversed(range(PATTERN_WEEKS))]
        self.year_start = self.week - timedelta(weeks=YEAR_WEEKS)
        self.patterns_from = self.today - timedelta(weeks=PATTERN_WEEKS)
        self.read_from = min(self.patterns_from, self.weeks[0])
        self.read_to = max(self.week_end, self.today + timedelta(days=8))

    def _read_items(self):
        """Without the tasks that were closed before the last year, so the page does not get slower each year."""
        with self.cal.store.open() as db:
            rows = db.execute(
                "SELECT id, kind, title, list_id, parent_id, start, end, all_day, minutes, rrule, state,"
                " done_at, created_at, source, work, deleted_at FROM item"
                " WHERE state = 'open' OR done_at >= :year_start"
                " OR id IN (SELECT substr(owner, 6) FROM focus WHERE start >= :year_start AND owner LIKE 'item:%')",
                {"year_start": str(self.year_start)},
            )
            items = {row["id"]: dict(row) for row in rows}
        for item in items.values():
            item["work"] = json.loads(item["work"]) if item["work"] else None
        return items

    def _read_done(self):
        year_start = str(self.year_start)
        for item in self.items.values():
            if item["state"] != "done" or item["deleted_at"] or (item["done_at"] or "") < year_start:
                continue
            owner = f"item:{item['id']}"
            self.done_at[owner, None] = item["done_at"]
            if not self._closed_with_its_task(item):
                self._add_done(owner, None, item["title"], item["done_at"], "task")
        with self.cal.store.open() as db:
            days = db.execute(
                "SELECT owner, key, start, end, done_at FROM occ WHERE state = 'done' AND (key >= ? OR done_at >= ?)",
                (year_start, year_start),
            ).fetchall()
        for day in days:
            self._add_done_day(day)
        self.done.sort(key=lambda thing: thing["at"])

    def _closed_with_its_task(self, item):
        """One tick closed the task and this subtask. It counts as one thing."""
        task = self.items.get(item["parent_id"])
        return bool(task) and task["state"] == "done" and task["done_at"] == item["done_at"]

    def _add_done_day(self, day):
        """One done day of a habit or of a repeated task."""
        owner, key = day["owner"], day["key"]
        kind, _, id_ = owner.partition(":")
        if kind == "habit" and id_ in self.habits:
            self._add_done(owner, key, self.habits[id_]["name"], day["start"] or key[:10], "habit")
        elif kind == "item" and id_ in self.items and not self.items[id_]["deleted_at"]:
            self.done_at[owner, key] = day["done_at"] or key
            self._add_done(owner, key, self.items[id_]["title"], self.done_at[owner, key], "task")

    def _add_done(self, owner, key, title, at, kind):
        self.done.append(
            {"owner": owner, "key": key, "title": title, "group": self.group_of(owner), "at": at, "kind": kind}
        )

    def _read_focus(self):
        with self.cal.store.open() as db:
            rows = db.execute(
                "SELECT id, round, owner, key, title, start, end FROM focus WHERE start >= ? ORDER BY start",
                (str(self.year_start),),
            ).fetchall()
        stretches = []
        for row in rows:
            stretch = {**dict(row), "end": row["end"] or clock.wall(self.now), "group": self.group_of(row["owner"])}
            stretch["start_utc"] = self.utc_minutes(stretch["start"])
            stretch["end_utc"] = self.utc_minutes(stretch["end"])
            if stretch["end_utc"] > stretch["start_utc"]:
                stretches.append(stretch)
        return stretches

    def _read_blocks(self):
        items = [
            block for block in self.cal.item_blocks(self.read_from, self.read_to) if block["kind"] in ("task", "event")
        ]
        blocks = items + self.cal.habit_blocks(self.read_from, self.read_to)
        for block in blocks:
            block["group"] = self.group_of(block["owner"])
        return blocks

    def group_of(self, owner):
        kind, _, id_ = (owner or "").partition(":")
        if kind == "habit" and id_ in self.habits:
            return owner
        if kind == "item" and id_ in self.items:
            list_id = self.items[id_]["list_id"]
            return f"list:{list_id if list_id in self.lists else 'inbox'}"
        return "none"

    def item_of(self, owner):
        """The task or the event of "item:3f2a", or None."""
        return self.items.get(owner.partition(":")[2])

    def look_of(self, group):
        """The name and the colour of a group, or of a place: "place:77aa"."""
        kind, _, id_ = group.partition(":")
        row = {"list": self.lists, "habit": self.habits, "place": self.place_rows}.get(kind, {}).get(id_)
        if row:
            return {"name": row["name"], "color": row["color"]}
        return {"name": "No place" if kind == "place" else "Something else", "color": "gray"}

    def color_of(self, owner):
        return self.look_of(self.group_of(owner))["color"]

    def utc_minutes(self, text):
        """A time on the wall as minutes in UTC, so a night with a change of the clock has its real length."""
        moment = clock.to_wall(text)
        day = moment.date()
        if day not in self._utc_offsets:
            self._utc_offsets[day] = self._utc_offset_of(day)
        offset = self._utc_offsets[day]
        if offset is None:
            offset = moment.replace(tzinfo=self.zone).utcoffset()
        return int((moment - offset - ZERO).total_seconds() // 60)

    def _utc_offset_of(self, day):
        """The distance of a whole day to UTC, or None when the clock changes on it. To ask it for each time is slow."""
        midnight = datetime(day.year, day.month, day.day, tzinfo=self.zone)
        begin, end = midnight.utcoffset(), (midnight + timedelta(days=1)).utcoffset()
        return begin if begin == end else None

    def day_of_stamp(self, stamp):
        """The day here at a moment in UTC ("2026-12-28T08:00:00Z")."""
        moment = datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
        return moment.astimezone(self.zone).date()

    def shown_time(self, text):
        """ "15:30", or "3:30 pm" when the person wants it so. From an hour, or from a day with an hour."""
        time = text if len(text) == len("15:30") else text[11:16]
        if self.settings["clock"] == 24:
            return time
        hour = int(time[:2])
        minutes = "" if time[3:] == "00" else time[2:]
        return f"{hour % 12 or 12}{minutes} {'am' if hour % 24 < 12 else 'pm'}"

    def shown_hour(self, hour):
        return self.shown_time(f"{hour:02}:00")

    def is_recent(self, day):
        """Is it in the time of the patterns, the last 12 weeks up to yesterday?"""
        return str(self.patterns_from) <= str(day)[:10] < str(self.today)

    @property
    def patterns_since(self):
        """The day when the data of the patterns begins."""
        if not self.first_day:
            return self.patterns_from
        return max(self.patterns_from, clock.to_day(self.first_day))

    def days_with_data(self):
        """Each day of the patterns, from the first one with data."""
        return [str(day) for day in clock.days(self.patterns_since, self.today)] if self.first_day else []

    def place_parts(self, day):
        return (self.places.get(day) or {}).get("parts") or []

    def place_at(self, day, minute):
        found = None
        for begin, place in self.place_parts(day):
            if clock.minutes_of(begin) <= minute:
                found = place
        return found

    def place_of(self, block):
        """The place where you are when this block starts."""
        return self.place_at(day_of(block), clock.minutes_of(block["start"][11:16]))

    def main_place(self, day):
        return self.main_place_of(self.place_parts(day))

    def main_place_of(self, parts):
        """The place where you are for most of your day."""
        edges = [*(clock.minutes_of(begin) for begin, _ in parts), clock.MINUTES_OF_A_DAY]
        minutes = defaultdict(int)
        for (_, place), (begin, end) in zip(parts, pairwise(edges), strict=True):
            minutes[place] += max(0, min(end, self.day_end) - max(begin, self.day_start))
        return max(minutes, key=minutes.get, default=None)

    def row(self, owner, title, day, say="", *, start=None, end=None, key=None, state=None):
        return {
            "owner": owner,
            "key": key,
            "title": title,
            "day": str(day)[:10],
            "start": start,
            "end": end,
            "say": say,
            "state": state,
            "color": self.color_of(owner),
        }

    def focus_row(self, focus, minutes):
        """The line of a focus round, or of one stretch of it."""
        start, end = focus["start"], focus["end"]
        return self.row(
            focus["owner"], focus["title"], start, duration(minutes), start=start, end=end, key=focus["key"]
        )

    def done_row(self, thing, say=""):
        return self.row(thing["owner"], thing["title"], thing["at"], say, key=thing["key"], state="done")

    def want(self, rule, text, have, need, unit):
        """Remember what a rule waits for: the page says what comes later, and after how much."""
        if have < need:
            self.wants.append({"rule": rule, "text": text, "have": have, "need": need, "unit": unit})

    @cached_property
    def rounds(self):
        return merge_rounds(stretch for stretch in self.focus if self.is_recent(stretch["start"]))

    def spans(self):
        if self._spans is None:
            self._spans = planned_and_real(self)
        return self._spans

    def waiting(self):
        """The open tasks without a day, the oldest first. A subtask waits together with its task, and a task of an
        agent does not wait for you."""
        archived = {id_ for id_, row in self.lists.items() if row["archived"]}
        waiting = [
            item
            for item in self.items.values()
            if item["kind"] == "task"
            and item["state"] == "open"
            and not item["start"]
            and not item["parent_id"]
            and not item["deleted_at"]
            and item["created_at"]
            and item["list_id"] not in archived
            and not is_by_agent(item["work"])
        ]
        return sorted(waiting, key=lambda item: item["created_at"])

    @cached_property
    def moves(self):
        return read_moves(self)

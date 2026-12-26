"""Tasks as a list. A repeated task is one line for its open day, and one for each week with closed days."""

import heapq
from datetime import timedelta
from itertools import islice

from . import clock, limits, repeat, special
from .item_blocks import in_zone
from .repeated_items import on_day
from .task_filter import clean_query, is_at, is_late, is_wanted

CLOSED = {"done": "done", "skipped": "wont"}  # the state of a day in the table `occ`: the state of its line
MOST_LINES = 1000
LINE_FIELDS = (
    "id",
    "kind",
    "title",
    "start",
    "end",
    "list_id",
    "section_id",
    "parent_id",
    "priority",
    "tags",
    "minutes",
    "state",
    "done_at",
    "ord",
    "pinned",
    "place_id",
    "work",
    "rrule",
    "special",
)
ONE_DAY = timedelta(days=1)
ONE_WEEK = timedelta(days=7)
LOOK_BACK = timedelta(days=60)
LOOK_AHEAD = timedelta(days=800)


def _open_day(row, occurrences, today):
    """The day of a repeat that a list shows: one that was missed in the last week, or else the next one."""
    first = clock.to_day(row["start"][:10])
    closed = {day for day, occurrence in occurrences.items() if occurrence["state"] != "open"}

    def open_days(start, end):
        return [day for day in repeat.dates(row["rrule"], first, start, end) if str(day) not in closed]

    missed = open_days(max(first, today - LOOK_BACK), today)
    last_missed = missed[-1] if missed and str(today) not in closed else None
    if last_missed and last_missed >= today - ONE_WEEK:
        return last_missed
    coming = open_days(today, today + LOOK_AHEAD)
    return coming[0] if coming else last_missed


def _last_day(row, occurrences, today):
    first = clock.to_day(row["start"][:10])
    gone = {day for day, occurrence in occurrences.items() if occurrence["state"] == "gone"}
    days = [day for day in repeat.dates(row["rrule"], first, first, today) if str(day) not in gone]
    return days[-1] if days else None


def _closed_weeks(row, occurrences, state, first_day):
    """[[(day, item)]]: the closed days with this state (or "all"), one list for each week. The newest are first."""
    weeks = {}
    for day, occurrence in sorted(occurrences.items(), reverse=True):
        closed = CLOSED.get(occurrence["state"])
        if closed and state in (closed, "all"):
            week = clock.monday(clock.to_day(day), first_day)
            item = {**on_day(row, day, occurrence), "state": closed, "done_at": occurrence["done_at"]}
            weeks.setdefault((week, closed), []).append((day, item))
    return list(weeks.values())


def _lines_of_a_repeat(row, occurrences, state, today, first_day):
    """[(day, item, closed days of the same week)]"""
    weeks = _closed_weeks(row, occurrences, state, first_day)
    lines = []
    if state in (row["state"], "all"):
        day = _open_day(row, occurrences, today)
        if not day and state == "all" and not weeks:
            day = _last_day(row, occurrences, today)  # the repeat is over, and a search still finds it
        if day:
            lines.append((str(day), on_day(row, str(day), occurrences.get(str(day))), []))
    for days in weeks:
        newest_day, item = days[0]
        lines.append((newest_day, item, days))
    return lines


def _line_without_repeat(row, today):
    if row["kind"] != "special":
        return None, row, []
    day = special.coming(row, today) or clock.to_day(row["start"][:10])
    return None, {**row, "start": str(day), "end": str(day + ONE_DAY), "special": special.shown(row, day)}, []


def _line(item, key, lists, titles_above):
    item_list = lists.get(item["list_id"]) or {}
    checklist = item["checklist"] or []
    return {
        **{name: item[name] for name in LINE_FIELDS},
        "parent": titles_above.get(item["parent_id"]),
        "owner": f"item:{item['id']}",
        "key": key,
        "all_day": bool(item["all_day"]),
        "note": (item["note"] or "")[:160],
        "color": item["color"] or item_list.get("color") or "gray",
        "steps": [sum(step["done"] for step in checklist), len(checklist)],
    }


def _week(closed_days, first_day, zone):
    """Two closed days or more of one week stand in one line."""
    if len(closed_days) < 2:
        return {}
    newest_day, _ = closed_days[0]
    week = clock.monday(clock.to_day(newest_day), first_day)
    return {"week": str(week), "days": [_closed_day(day, in_zone(item, zone)) for day, item in closed_days]}


def _closed_day(day, item):
    return {
        "key": day,
        "start": item["start"],
        "end": item["end"],
        "title": item["title"],
        "done_at": item["done_at"],
        "all_day": bool(item["all_day"]),
    }


def _first_lines(lines, query):
    """The newest closed task is first, and the next special day. Other lines keep the order of the lists."""
    if query.get("state") in ("done", "wont"):
        return heapq.nlargest(MOST_LINES, lines, key=lambda line: line["done_at"] or "")
    if query.get("kinds") == ["special"]:
        return heapq.nsmallest(MOST_LINES, lines, key=lambda line: line["start"] or "")
    return list(islice(lines, MOST_LINES))


class TaskListPart:
    def tasks(self, query=None):
        """The tasks and notes that match a filter. A repeated task shows its next open day, or the last day that was
        missed. Its closed days are one line for each week, with `week` (its first day) and `days`."""
        query = clean_query(query or {})
        with self.store.open():
            return _first_lines(self._each_line(query), query)

    def _each_line(self, query):
        state = query.get("state", "open")
        today = self.now().date()
        zone = self.zone
        first_day = self.store.setting("first_day", 0)
        lists = {one["id"]: one for one in self.store.all("list")}
        archived_lists = {key for key, one in lists.items() if one["archived"]}
        occurrences = self.item_occurrences(today - LOOK_BACK if state == "open" else "")
        titles_above = self._titles_of_tasks_with_subtasks()
        for row in self._each_row_in_state(state):
            if not is_wanted(row, query, archived_lists):
                continue
            if not limits.fits(row):  # no view can show it, so here you find it, and give it another day
                row = {**row, "kind": "task", "special": None, "start": None, "end": None, "rrule": None}
            if row["rrule"]:
                lines = _lines_of_a_repeat(row, occurrences.get(row["id"], {}), state, today, first_day)
            else:
                lines = [_line_without_repeat(row, today)]
            for key, item, closed_days in lines:
                item = in_zone(item, zone)
                if is_at(query.get("when"), item, today):
                    week = _week(closed_days, first_day, zone)
                    yield {**_line(item, key, lists, titles_above), "late": is_late(item, today), **week}

    def _each_row_in_state(self, state):
        """A repeat has a state for each day, so it is always one of them."""
        has_state = "(:state = 'all' OR state = :state OR rrule IS NOT NULL)"
        return self.store.each("item", f"deleted_at IS NULL AND {has_state}", {"state": state}, "ord, created_at DESC")

    def _titles_of_tasks_with_subtasks(self):
        with self.store.open() as db:
            rows = db.execute(
                "SELECT id, title FROM item WHERE deleted_at IS NULL"
                " AND id IN (SELECT parent_id FROM item WHERE parent_id IS NOT NULL)"
            )
            return {row["id"]: row["title"] for row in rows}

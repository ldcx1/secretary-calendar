"""Stays: from a day to a day, other places than in the normal week. A trip has one place. Some weeks with other hours
have a week of their own: seven days from Monday, and None for a day that stays as it is.

The shorter stay lies on top of the longer one, and one day (`place_day`) on top of all."""

from collections import defaultdict
from datetime import timedelta

from . import clock, day_parts
from .clock import MINUTES_OF_A_DAY, Wrong
from .days import wanted_places
from .fields import line
from .limits import FIRST_YEAR, LAST_YEAR, LONGEST_DAYS
from .store import new_id
from .tables import columns_of

DAYS_OF_THE_WEEK = range(7)
MOST_DAYS_TO_LOOK_AT = 92
ON_THESE_DAYS = "last >= ? AND first < ?"
A_DAY = timedelta(days=1)
A_WEEK = timedelta(days=7)


def _length(stay):
    return clock.to_day(stay["last"]) - clock.to_day(stay["first"])


def from_below(stays):
    """The longest first. With the same length, the newer one comes later, so it lies on top."""
    return sorted(stays, key=lambda stay: (-_length(stay), stay["ord"]))


def day_in(stay, day, below):
    """The parts of this day with the stay on it, or None when the stay says nothing about this day."""
    name = str(day)
    parts = stay["week"][day.weekday()]
    if not stay["first"] <= name <= stay["last"] or parts is None:
        return None
    begin = clock.minutes_of(stay["begin"]) if stay["begin"] and name == stay["first"] else 0
    end = clock.minutes_of(stay["end"]) if stay["end"] and name == stay["last"] else MINUTES_OF_A_DAY
    return day_parts.lay_over(below, parts, begin, end)


def places_in(stay):
    return {place for parts in stay["week"] for _, place in parts or []}


def _day_after(stay):
    return clock.to_day(stay["last"]) + A_DAY


def _spans_of_places(stay):
    """{place: [(first minute, last minute) for each day of its week]}"""
    found = defaultdict(list)
    for parts in stay["week"]:
        for begin, end, place in day_parts.spans_of(parts) if parts is not None else ():
            found[place].append((begin, end))
    return found


def view_of(stay, home):
    """The stay with its most important `place`, and the `hours` there when they are the same on each day. A person who
    goes to the office from 11 to 19 is at home for the other hours, but the stay is about the office."""
    spans = _spans_of_places(stay)
    others = [place for place in spans if place not in (home, None)]
    minutes = {place: sum(end - begin for begin, end in spans[place]) for place in others or spans}
    place = max(minutes, key=minutes.get)
    hours = set(spans[place])
    is_whole_day = hours == {(0, MINUTES_OF_A_DAY)}
    same = None if is_whole_day or len(hours) > 1 else [day_parts.hour_of(minute) for minute in min(hours)]
    return {**stay, "place": place, "hours": same}


class StaysPart:
    def stays(self, start, end):
        """The stays that touch the days from start to the day before end, the lowest one first."""
        return from_below(self.store.all("stay", ON_THESE_DAYS, (str(start), str(end))))

    def stay(self, key):
        """A stay, and what a person wants to know about it: the days of their own in it, the shorter stays on it, and
        what needs another place. A stay that is gone, for example after an undo, is None."""
        stay = self.store.get("stay", str(key))
        if not stay:
            return {"stay": None}
        others = self.stays(stay["first"], _day_after(stay))
        ids = [other["id"] for other in others]
        days = self.store.all("place_day", "day >= ? AND day <= ?", (stay["first"], stay["last"]), order="day")
        return {
            "stay": self.view_of_stay(stay),
            "days": days,
            "on_top": self.views_of_stays(others[ids.index(key) + 1 :]),
            "elsewhere": self._what_is_elsewhere(stay),
        }

    def stays_in_view(self, start, end):
        return self.views_of_stays(self.stays(start, end))

    def views_of_stays(self, stays):
        weeks = self.store.all("place_week", order="since") if stays else []
        return [view_of(stay, day_parts.home_of(day_parts.week_on(weeks, stay["first"]))) for stay in stays]

    def view_of_stay(self, stay):
        return self.views_of_stays([stay])[0]

    def stored_stay(self, key):
        stay = self.store.get("stay", str(key))
        if not stay:
            raise Wrong("this time is not there any more")
        return stay

    def _what_is_elsewhere(self, stay):
        """The open tasks, events and habits that need another place while this stay lasts, from today on."""
        today = self.now().date()
        first = max(clock.to_day(stay["first"]), today)
        last = min(clock.to_day(stay["last"]), first + timedelta(days=MOST_DAYS_TO_LOOK_AT))
        if last < first:
            return []
        data = self.range(first, last + A_DAY)
        found = {}
        for block in data["blocks"]:
            if block["wrong_place"] and data["places"][block["start"][:10]].get("stay") == stay["id"]:
                about = {name: block[name] for name in ("owner", "kind", "title")}
                new = {**about, "places": wanted_places(block), "starts": [], "keys": []}
                entry = found.setdefault(block["owner"], new)
                entry["starts"].append(block["start"])
                entry["keys"].append(block["key"])
        return list(found.values())

    def new_stay(self, data):
        """The row of a stay that is made or changed, when all of it is right: {id, first, last, begin, end, name,
        week}. In the place of `week` you can name a `place`, with its `hours` and the days of the week (`weekdays`).
        """
        old = self.stored_stay(data["id"]) if data.get("id") else {}
        if not old:
            self.room_for("stay")
        fields = {name: data[name] for name in ("first", "last", "begin", "end", "name") if name in data}
        stay = {**dict.fromkeys(columns_of("stay")), **old, **fields}
        stay |= {**_checked_days(stay), "name": line(stay["name"], 80)}
        if "week" in data:
            stay["week"] = self._clean_week(data["week"])
        elif "place" in data:
            stay["week"] = self._week_with_place(stay, data)
        elif old:
            stay["week"] = self._week_with_more_days(stay)
        _check_that_it_counts(stay)
        return stay if old else {**stay, "id": new_id(), "ord": self._next_ord()}

    def put_stay(self, data, who):
        """Make or change a stay: see `new_stay`. `clear`: days of their own that follow it again."""
        stay = self.new_stay(data)
        with self.store.change(who, f"Places: {self.words_of_stay(stay)}") as change:
            for day in data.get("clear") or []:
                change.drop("place_day", str(clock.to_day(day)))
            change.put("stay", stay)
            self._bring_back(change, stay, who)
        return self.view_of_stay(self.stored_stay(stay["id"]))

    def drop_stay(self, key, who):
        stay = self.stored_stay(key)
        with self.store.change(who, f"Remove places: {self.words_of_stay(stay)}") as change:
            change.drop("stay", key)
            self._bring_back(change, stay, who)

    def skip_in_stay(self, key, habit_id, who):
        """Skip a habit on the days of this stay where it is at another place."""
        stay = self.stored_stay(key)
        owner = f"habit:{habit_id}"
        entry = next((entry for entry in self._what_is_elsewhere(stay) if entry["owner"] == owner), None)
        if not entry:
            raise Wrong("nothing of this habit is at another place")
        with self.store.change(who, f"Skip {entry['title']}: {self.words_of_stay(stay)}") as change:
            for day in entry["keys"]:
                self.set_occurrence(habit_id, day, {"state": "skipped"}, who)
            skipped = (stay["skipped"] or []) + [[habit_id, day] for day in entry["keys"]]
            change.put("stay", {"id": stay["id"], "skipped": skipped})
        return len(entry["keys"])

    def _bring_back(self, change, stay, who):
        """The habits that were skipped for this stay, on the days that it does not have any more."""
        is_there = change.get("stay", stay["id"]) is not None
        kept = []
        for habit_id, key in stay["skipped"] or []:
            if is_there and stay["first"] <= key[:10] <= stay["last"]:
                kept.append([habit_id, key])
                continue
            occurrence = change.get("occ", f"{habit_id}|{key}")
            habit = change.get("habit", habit_id)
            if habit and not habit["deleted_at"] and occurrence and occurrence["state"] == "skipped":
                self.set_occurrence(habit_id, key, {"state": "open"}, who)
        if is_there and stay["skipped"]:
            change.put("stay", {"id": stay["id"], "skipped": kept})

    def drop_stays_at(self, change, place, who):
        """A place goes away, and with it the stays that have no other place."""
        for stay in change.all("stay"):
            if places_in(stay) == {place}:
                self.drop_stay(stay["id"], who)

    def name_of_stay(self, stay):
        """The name that it has, else "Lake house" or "Office 11:00 to 19:00"."""
        if stay["name"]:
            return stay["name"]
        view = self.view_of_stay(stay)
        place = self.store.get("place", view["place"])
        hours = f" {view['hours'][0]} to {view['hours'][1]}" if view["hours"] else ""
        return f"{place['name'] if place else day_parts.NO_PLACE}{hours}"

    def words_of_stay(self, stay):
        """ "Lake house, 14 to 28 January"."""
        return f"{self.name_of_stay(stay)}, {_days_in_words(stay)}"

    def _clean_week(self, week):
        if not isinstance(week, list) or len(week) != len(DAYS_OF_THE_WEEK):
            raise Wrong("a week has seven days")
        return [None if parts is None else self.clean_parts(parts) for parts in week]

    def _week_with_place(self, stay, data):
        """What the days have below this stay, with the hours of the place in it. Some hours from Monday to Wednesday
        are for these three days, and a trip is for each day that it gets later."""
        weekdays = data.get("weekdays") or (_weekdays_of(stay) if data.get("hours") else DAYS_OF_THE_WEEK)
        below = [other for other in self.stays(stay["first"], _day_after(stay)) if other["id"] != stay.get("id")]
        first = clock.to_day(stay["first"])
        week = [None] * len(DAYS_OF_THE_WEEK)
        for day in clock.days(first, first + A_WEEK):
            if day.weekday() in weekdays:
                parts = self.day_without_exceptions(day, below)
                week[day.weekday()] = self.parts_with_place(parts, day, data)
        return week

    def _week_with_more_days(self, stay):
        """The same hours on the days that are new in it. From the second week on, the first one repeats."""
        view = self.view_of_stay(stay)
        weekdays = _weekdays_of(stay)
        is_one_week = clock.to_day(stay["last"]) - clock.to_day(stay["first"]) < A_WEEK
        is_complete = all(stay["week"][number] is not None for number in weekdays)
        if not view["hours"] or not is_one_week or is_complete:
            return stay["week"]
        return self._week_with_place(stay, {"place": view["place"], "hours": view["hours"], "weekdays": weekdays})

    def _next_ord(self):
        with self.store.open() as db:
            return db.execute("SELECT coalesce(max(ord), 0) + 1 FROM stay").fetchone()[0]


def _checked_days(stay):
    first, last = clock.to_day(stay.get("first")), clock.to_day(stay.get("last"))
    if last < first:
        raise Wrong("the last day is before the first one")
    if last - first > LONGEST_DAYS:
        raise Wrong(f"it is longer than {LONGEST_DAYS.days} days")
    if first.year < FIRST_YEAR or last.year > LAST_YEAR:
        raise Wrong(f"the calendar goes from the year {FIRST_YEAR} to {LAST_YEAR}")
    begin, end = stay["begin"] or None, stay["end"] or None
    is_in_order = clock.minutes_of(begin or "00:00") < clock.minutes_of(end or "24:00")
    if first == last and not is_in_order:
        raise Wrong("the last hour is before the first one")
    return {"first": str(first), "last": str(last), "begin": begin, "end": end}


def _check_that_it_counts(stay):
    if not stay["week"]:
        raise Wrong("a place is missing")
    first, last = clock.to_day(stay["first"]), clock.to_day(stay["last"])
    days = clock.days(first, min(last + A_DAY, first + A_WEEK))
    if all(stay["week"][day.weekday()] is None for day in days):
        raise Wrong("none of these days is in it")


def _weekdays_of(stay):
    """The days of the week that it has: all of them, or fewer when it is shorter than a week."""
    first, last = clock.to_day(stay["first"]), clock.to_day(stay["last"])
    return sorted({day.weekday() for day in clock.days(first, min(last + A_DAY, first + A_WEEK))})


def _days_in_words(stay):
    first, last = clock.to_day(stay["first"]), clock.to_day(stay["last"])
    if first == last:
        return f"{first.day} {first:%B}"
    is_one_month = (first.year, first.month) == (last.year, last.month)
    return f"{first.day}{'' if is_one_month else f' {first:%B}'} to {last.day} {last:%B}"

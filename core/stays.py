"""Stays: from a day to a day, other places than in the normal week.

A stay has a week: an entry for each day of the week, from Monday. An entry is
  None                                      this day stays as it is
  {"place": id, "hours": None}              at this place all day
  {"place": id, "hours": ["11:00", "19:00"]}   only then, and around it is what lies below the stay
  [["00:00", id], ["13:00", id]]            all the parts of the day (day_parts.py)

The shorter stay lies on top of the longer one, and one day (`place_day`) on top of all. Nothing is copied from below:
when that changes, the days of the stay change with it."""

import time
from collections import defaultdict
from datetime import timedelta

from . import clock, day_parts, fields
from .clock import MINUTES_OF_A_DAY, Wrong
from .limits import FIRST_YEAR, LAST_YEAR, LONGEST_DAYS
from .store import new_id
from .tables import columns_of

DAYS_OF_THE_WEEK = range(7)
NAMES_OF_DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
ALL_DAY = (0, MINUTES_OF_A_DAY)
ON_THESE_DAYS = "last >= ? AND first < ?"
IS_COMPLETE = "first IS NOT NULL AND last IS NOT NULL AND week IS NOT NULL"
A_DAY = timedelta(days=1)
A_WEEK = timedelta(days=7)


def _ends(stay):
    return clock.to_day(stay["first"]), clock.to_day(stay["last"])


def _length(stay):
    first, last = _ends(stay)
    return last - first


def from_below(stays):
    """The longest first. With the same length, the newer one comes later, so it lies on top."""
    return sorted(stays, key=lambda stay: (-_length(stay), stay["ord"]))


def parts_of(entry, below, home):
    """The parts of a day with this entry of a week on it."""
    if isinstance(entry, list):
        return entry
    return day_parts.with_place(below, entry["place"], entry["hours"], home)


def day_in(stay, day, below, home):
    """The parts of this day with the stay on it, or None when the stay says nothing about this day."""
    name = str(day)
    entry = stay["week"][day.weekday()]
    if not stay["first"] <= name <= stay["last"] or entry is None:
        return None
    begin = clock.minutes_of(stay["begin"]) if stay["begin"] and name == stay["first"] else 0
    end = clock.minutes_of(stay["end"]) if stay["end"] and name == stay["last"] else MINUTES_OF_A_DAY
    return day_parts.lay_over(below, parts_of(entry, below, home), begin, end)


def days_of(stay):
    """The days that it changes: a stay from Monday to Friday has no Saturday."""
    first, last = _ends(stay)
    return {str(day) for day in clock.days(first, last + A_DAY) if stay["week"][day.weekday()] is not None}


def weekdays_of(stay):
    return [number for number in DAYS_OF_THE_WEEK if stay["week"][number] is not None]


def weekdays_in(stay):
    """The days of the week that it really has: a trip from Tuesday to Wednesday is not on a Friday."""
    return [number for number in _weekdays_between(*_ends(stay)) if stay["week"][number] is not None]


def _spans_of_places(stay):
    """{place: [(first minute, last minute) for each day of its week]}"""
    found = defaultdict(list)
    for entry in stay["week"]:
        if isinstance(entry, dict):
            hours = entry["hours"]
            found[entry["place"]].append(tuple(map(clock.minutes_of, hours)) if hours else ALL_DAY)
        elif entry is not None:
            for begin, end, place in day_parts.spans_of(entry):
                found[place].append((begin, end))
    return found


def is_one_place(stay):
    """Is it the same place for all of its days, without other hours?"""
    spans = list(_spans_of_places(stay).values())
    return len(spans) == 1 and set(spans[0]) == {ALL_DAY}


def view_of(stay, home):
    """The stay with its most important `place`, and the `hours` there when they are the same on each day. A person who
    goes to the office from 11 to 19 is at home for the other hours, but the stay is about the office."""
    spans = _spans_of_places(stay)
    others = [place for place in spans if place not in (home, None)]
    minutes = {place: sum(end - begin for begin, end in spans[place]) for place in others or spans}
    place = max(minutes, key=minutes.get)
    hours = set(spans[place])
    is_at_some_hours = len(hours) == 1 and hours != {ALL_DAY}
    same = [day_parts.hour_of(minute) for minute in min(hours)] if is_at_some_hours else None
    shown = {name: value for name, value in stay.items() if name != "ord"}  # The order of the answer says it.
    return {**shown, "place": place, "hours": same}


class StaysPart:
    def stays(self, start, end):
        """The stays that touch the days from start to the day before end, the lowest one first."""
        return from_below(self.stays_where(ON_THESE_DAYS, (str(start), str(end))))

    def stays_where(self, where="1", args=(), order=None):
        """All stays are read here. One without its days or its week is broken: it stands nowhere, and stops nothing."""
        return self.store.all("stay", f"{where} AND {IS_COMPLETE}", args, order)

    def stay(self, key):
        """A stay, and what a person wants to know about it: the days of their own in it, the shorter stays on it, and
        what needs another place. A stay that is gone, for example after an undo, is None."""
        stay = self.store.get("stay", str(key))
        if not stay:
            return {"stay": None}
        first, last = _ends(stay)
        its_days = days_of(stay)
        others = self.stays(first, last + A_DAY)
        ids = [other["id"] for other in others]
        on_top = [other for other in others[ids.index(key) + 1 :] if its_days & days_of(other)]
        own_days = self.store.all("place_day", "day >= ? AND day <= ?", (str(first), str(last)), order="day")
        return {
            "stay": self.view_of_stay(stay),
            "days": [day for day in own_days if day["day"] in its_days],
            "on_top": self.views_of_stays(on_top),
            "elsewhere": self.what_is_elsewhere(stay),
        }

    def stays_in_view(self, start, end):
        return self.views_of_stays(self.stays(start, end))

    def views_of_stays(self, stays):
        weeks = self.store.all("place_week", order="since") if stays else []
        return [view_of(stay, day_parts.home_of(day_parts.week_on(weeks, stay["first"]))) for stay in stays]

    def view_of_stay(self, stay):
        return self.views_of_stays([stay])[0]

    def stored_stay(self, key):
        found = self.stays_where("id = ?", (str(key),))
        if not found:
            raise Wrong("this time is not there any more")
        return found[0]

    def new_stay(self, data):
        """The row of a stay that is made or changed: {id, first, last, begin, end, name, week}. What `data` does not
        say stays as it was. In the place of `week`: a `place`, its `hours`, and the days of the week (`weekdays`)."""
        old = self.stored_stay(data["id"]) if data.get("id") else None
        if not old:
            self.room_for("stay")
        given = {name: data[name] for name in ("first", "last", "begin", "end", "name") if name in data}
        stay = {**dict.fromkeys(columns_of("stay")), **(old or {}), **given}
        stay |= {**_checked_days(stay, given), "name": fields.line(stay["name"], 80)}
        stay["week"] = self._new_week(stay, old, data)
        _check_that_it_counts(stay)
        return stay if old else {**stay, "id": new_id(), "ord": self._next_ord()}

    def put_stay(self, data, who):
        """Make or change a stay: see `new_stay`. `clear`: days of their own that follow it again."""
        with self.change_of_places(who, lambda: f"Places: {self.words_of_stay(stay)}") as change:
            stay = self.new_stay(data)
            for day in clean_days(data.get("clear")):
                change.drop("place_day", day)
            change.put("stay", stay)
        return self.view_of_stay(stay)

    def drop_stay(self, key, who):
        with self.change_of_places(who, lambda: f"Remove places: {self.words_of_stay(stay)}") as change:
            stay = self.stored_stay(key)
            change.drop("stay", stay["id"])

    def drop_stays_at(self, place, who):
        """A place goes away, and with it the stays that are about this place."""
        for stay in self.views_of_stays(self.stays_where()):
            if stay["place"] == place:
                self.drop_stay(stay["id"], who)

    def name_of_stay(self, stay):
        """The name that it has, else "Lake house" or "Office 11:00 to 19:00"."""
        if stay["name"]:
            return stay["name"]
        view = self.view_of_stay(stay)
        place = self.store.get("place", view["place"])
        hours = f" {view['hours'][0]} to {view['hours'][1]}" if view["hours"] else ""
        return f"{place['name'] if place else day_parts.AWAY}{hours}"

    def words_of_stay(self, stay):
        """ "Lake house, 14 to 28 January"."""
        return f"{self.name_of_stay(stay)}, {_days_in_words(*_ends(stay), self.now().date())}"

    def words_of_always(self, stay):
        """ "Mon to Fri from 4 January: Office 11:00 to 19:00"."""
        first, _ = _ends(stay)
        days = _weekdays_in_words(weekdays_in(stay))
        return f"{days} from {_days_in_words(first, first, self.now().date())}: {self.name_of_stay(stay)}"

    def _new_week(self, stay, old, data):
        if "week" in data:
            return self._clean_week(data["week"])
        if not old and "place" not in data:
            raise Wrong("a place is missing")
        week = _week_on_other_days(old, stay) if old else [None] * len(DAYS_OF_THE_WEEK)
        weekdays = fields.weekdays(data["weekdays"]) if data.get("weekdays") else None
        if "place" not in data and "hours" not in data:
            return _on_weekdays(week, weekdays) if weekdays else week
        before = self.view_of_stay({**stay, "week": week}) if old else {"place": None, "hours": None}
        entry = {
            "place": self.known_place(data.get("place", before["place"])),
            "hours": fields.hours(data.get("hours", before["hours"])),
        }
        if not weekdays:
            weekdays = _usual_weekdays(stay, week, before, entry)
        return [entry if number in weekdays else None for number in DAYS_OF_THE_WEEK]

    def _clean_week(self, week):
        if not isinstance(week, list) or len(week) != len(DAYS_OF_THE_WEEK):
            raise Wrong("a week has seven days")
        return [self._clean_entry(entry) for entry in week]

    def _clean_entry(self, entry):
        if entry is None or isinstance(entry, list):
            return None if entry is None else self.clean_parts(entry)
        if not isinstance(entry, dict):
            raise Wrong("a day of the week must be null, a list of parts, or a place with its hours")
        return {"place": self.known_place(entry.get("place")), "hours": fields.hours(entry.get("hours"))}

    def _next_ord(self):
        """The moment, so it comes after each other stay, also after one that is removed and comes back with an undo."""
        with self.store.open() as db:
            last = db.execute("SELECT coalesce(max(ord), 0) FROM stay").fetchone()[0]
        return max(last + 1, time.time_ns() // 1_000_000)


def clean_days(value):
    if not isinstance(value or [], list):
        raise Wrong('days must be a list, for example ["2026-12-28"]')
    return [str(clock.to_day(day)) for day in value or []]


def _checked_days(stay, given):
    first, last = _ends(stay)
    if last < first:
        raise Wrong("the last day is before the first one")
    if last - first > LONGEST_DAYS:
        raise Wrong(f"it is longer than {LONGEST_DAYS.days} days")
    if first.year < FIRST_YEAR or last.year > LAST_YEAR:
        raise Wrong(f"the calendar goes from the year {FIRST_YEAR} to {LAST_YEAR}")
    begin, end = stay["begin"] or None, stay["end"] or None
    is_in_order = clock.minutes_of(begin or "00:00") < clock.minutes_of(end or "24:00")
    if first == last and not is_in_order:
        if "begin" in given or "end" in given:
            raise Wrong("the last hour is before the first one")
        begin = end = None  # they were for two days
    return {"first": str(first), "last": str(last), "begin": begin, "end": end}


def _weekdays_between(first, last):
    """The days of the week from the first day to the last one: all of them, or fewer when it is less than a week."""
    return sorted({day.weekday() for day in clock.days(first, min(last + A_DAY, first + A_WEEK))})


def _check_that_it_counts(stay):
    if not weekdays_in(stay):
        raise Wrong("none of these days is in it")


def _usual_weekdays(stay, week, before, entry):
    """The days of the week, when nobody named them. A trip is for each day, also for those that it gets later. Some
    hours from Monday to Wednesday are for these three days."""
    in_it = _weekdays_between(*_ends(stay))
    present = weekdays_of({"week": week})
    has_gaps = not set(in_it) <= set(present)
    is_the_same_kind = bool(before["hours"]) == bool(entry["hours"])
    if present and (has_gaps or is_the_same_kind):
        return present
    return in_it if entry["hours"] else DAYS_OF_THE_WEEK


def _on_weekdays(week, weekdays):
    """The same week on other days. A new day is as the first one that is there."""
    usual = next(entry for entry in week if entry is not None)
    return [None if n not in weekdays else usual if week[n] is None else week[n] for n in DAYS_OF_THE_WEEK]


def _week_on_other_days(old, stay):
    """The week of a stay that gets other days. When all of it moves, "each Friday" becomes "each Saturday". When it
    gets longer within one week, a new day is as the day beside it. From the second week on, the first one repeats."""
    week = old["week"]
    (old_first, old_last), (first, last) = _ends(old), _ends(stay)
    if last - first == old_last - old_first:
        moved = (first - old_first).days
        return [week[(number - moved) % len(week)] for number in DAYS_OF_THE_WEEK]
    if max(last, old_last) - min(first, old_first) >= A_WEEK:
        return week
    beside = {day.weekday(): week[old_last.weekday()] for day in clock.days(old_last + A_DAY, last + A_DAY)}
    beside |= {day.weekday(): week[old_first.weekday()] for day in clock.days(first, old_first)}
    return [beside.get(number, week[number]) for number in DAYS_OF_THE_WEEK]


def _weekdays_in_words(numbers):
    """ "Each Tue and Wed", "Mon to Fri", "Each day"."""
    if len(numbers) == len(DAYS_OF_THE_WEEK):
        return "Each day"
    is_a_row = len(numbers) > 2 and numbers[-1] - numbers[0] == len(numbers) - 1
    if is_a_row:
        return f"{NAMES_OF_DAYS[numbers[0]]} to {NAMES_OF_DAYS[numbers[-1]]}"
    *others, last = (NAMES_OF_DAYS[number] for number in numbers)
    return f"Each {', '.join(others)} and {last}" if others else f"Each {last}"


def _days_in_words(first, last, today):
    """ "14 to 28 January". The year stands there when it is not the one of today."""
    end = f"{last.day} {last:%B}{_year_in_words(last, today)}"
    if first == last:
        return end
    if (first.year, first.month) == (last.year, last.month):
        return f"{first.day} to {end}"
    is_one_year = first.year == last.year
    return f"{first.day} {first:%B}{'' if is_one_year else _year_in_words(first, today)} to {end}"


def _year_in_words(day, today):
    return "" if day.year == today.year else f" {day.year}"

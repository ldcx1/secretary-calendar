"""Places: where the person is on a day. A day has parts: [["00:00", place], ["13:00", place]].
Three layers say it: a normal week that repeats, above it the stays (stays.py), and above them one day that differs."""

from . import clock, day_parts, fields
from .clock import MINUTES_OF_A_DAY, Wrong
from .stays import A_DAY, DAYS_OF_THE_WEEK, clean_days, day_in, parts_of, weekdays_in

MOST_DAYS = 400


class PlacesPart:
    def places(self, start, end):
        """The parts of each day from start to the day before end. `own`: this day differs alone. `stay`: the stay that
        you see on this day. `away`: the word for a day on which the person has no place on purpose."""
        weeks = self.store.all("place_week", order="since")
        rows = self.store.all("place_day", "day >= ? AND day < ?", (str(start), str(end)))
        own_parts = {row["day"]: row["parts"] for row in rows}
        stays = self.stays(start, end)
        names = {stay["id"]: stay["name"] for stay in stays}
        known = {place["id"] for place in self.store.all("place")}
        found = {}
        for day in clock.days(start, end):
            is_own = str(day) in own_parts
            parts, stay = _with_stays(day_parts.week_on(weeks, day), day, stays)
            if is_own:
                parts, stay = own_parts[str(day)], None
            parts = [[begin, place if place in known else None] for begin, place in parts]
            has_a_place = any(place for _, place in parts)
            if is_own or stay or has_a_place:
                found[str(day)] = {"parts": parts, "own": is_own}
            if stay:
                found[str(day)]["stay"] = stay
            if (is_own or stay) and not has_a_place:
                found[str(day)]["away"] = names.get(stay) or day_parts.AWAY
        return found

    def planned_places(self):
        """What differs from the normal week, from today on: the stays and the single days."""
        today = str(self.now().date())
        stays = self.stays_where("last >= ?", (today,), order="first, last")
        days = self.store.all("place_day", "day >= ?", (today,), order="day")
        return {"stays": self.views_of_stays(stays), "days": days[:MOST_DAYS]}

    def set_places(self, day_names, parts, who):
        """Set the places of some days. `parts` None: the days follow the stays and the normal week again."""
        days = sorted(set(clean_days(day_names)))[:MOST_DAYS]
        new = None if parts is None else self.clean_parts(parts)
        with self.change_of_places(who, f"Places of {len(days)} {'day' if len(days) == 1 else 'days'}") as change:
            for day in days:
                if new is None:
                    change.drop("place_day", day)
                else:
                    change.put("place_day", {"day": day, "parts": new})

    def be_at(self, data, who):
        """Be at one place from `first` to `last`, all day or for some `hours`: {place, first, last, hours, weekdays}.
        One day changes only this day. More days are a stay, and that is the answer."""
        first = clock.to_day(data.get("first"))
        if str(first) != (data.get("last") or str(first)):
            return self.put_stay({name: value for name, value in data.items() if name != "id"}, who)
        with self.change_of_places(who, "Places of 1 day"):
            there = self.places(first, first + A_DAY).get(str(first), {"parts": []})
            place, hours = self.known_place(data.get("place")), fields.hours(data.get("hours"))
            home = day_parts.home_of(self.week(first))
            self.set_places([str(first)], day_parts.with_place(there["parts"], place, hours, home), who)
        return None

    def set_week(self, days, since, who, clear=()):
        """The normal week from the week of `since` on. The weeks before it keep their places. A day of the week that is
        None stays as it is. The days in `clear` follow it again. For the answer see `_change_weeks`."""
        if not isinstance(days, list) or len(days) != len(DAYS_OF_THE_WEEK):
            raise Wrong("a week has seven days")
        clean = [None if parts is None else self.clean_parts(parts) for parts in days]
        with self.change_of_places(who, "Normal week of places") as change:
            for day in clean_days(clear):
                change.drop("place_day", day)
            return _change_weeks(change, clock.monday(clock.to_day(since)), clean)

    def make_always(self, key, who):
        """The days of a stay are the normal week from its first day on, and the stay goes away. A trip of two days
        gives only these two days of the week. For the answer see `_change_weeks`."""
        with self.change_of_places(who, lambda: self.words_of_always(stay)) as change:
            stay = self.stored_stay(key)
            change.drop("stay", stay["id"])
            return self._put_into_the_week(change, stay)

    def be_always_at(self, data, who):
        """Be at one place in each week from the day `first` on: {place, first, hours, weekdays}."""
        a_week_later = clock.to_day(data.get("first")) + 6 * A_DAY
        with self.change_of_places(who, lambda: self.words_of_always(stay)) as change:
            weekdays = data.get("weekdays") or list(DAYS_OF_THE_WEEK)
            stay = self.new_stay({**data, "id": None, "last": str(a_week_later), "weekdays": weekdays})
            return self._put_into_the_week(change, stay)

    def _put_into_the_week(self, change, stay):
        first = clock.to_day(stay["first"])
        usual = self.week(first)
        home = day_parts.home_of(usual)
        weekdays = weekdays_in(stay)
        days = [
            parts_of(entry, below, home) if number in weekdays else None
            for number, (entry, below) in enumerate(zip(stay["week"], usual, strict=True))
        ]
        return _change_weeks(change, first, days)

    def week(self, day):
        """The parts of the seven days of the normal week that counts on this day."""
        return day_parts.week_on(self.store.all("place_week", "since <= ?", (str(day),), "since"), day)

    def later_weeks(self, day):
        """The normal weeks that begin to count after this day."""
        return self.store.all("place_week", "since > ?", (str(day),), "since")

    def undo(self, number, who):
        """Undo a change, and what follows from it for the habits that were skipped."""
        with self.change_of_places(who, lambda: f"Undo: {title}") as change:
            title = self.store.undo(number, who)
            self._check_places_of_stays(change)
        return title

    def _check_places_of_stays(self, change):
        """A stay that comes back when its place is gone, or that loses its place, would say "you are away"."""
        changed = {key for table, key in change.rows if table in ("stay", "place")}
        if not changed:
            return
        known = {place["id"] for place in change.all("place")} | {None}
        for stay in self.views_of_stays(self.stays_where()):
            if stay["place"] not in known and changed & {stay["id"], stay["place"]}:
                raise Wrong("a place is missing then. Undo the newer change first")

    def at_place(self, places, start, end, wanted):
        """Is one of the wanted places the place of the whole block? A day without a place says no."""
        parts = places.get(start[:10], {}).get("parts")
        if not parts:
            return False
        begin = clock.minutes_of(start[11:])
        ends_on_this_day = end[:10] == start[:10]
        finish = clock.minutes_of(end[11:]) if ends_on_this_day else MINUTES_OF_A_DAY
        spans = day_parts.spans_of(parts)
        during = [place for part_begin, part_end, place in spans if part_begin < finish and part_end > begin]
        return all(place in wanted for place in during)

    def known_place(self, value):
        """The id of a place, or None for no place."""
        if not value:
            return None
        if not isinstance(value, str) or not self.store.get("place", value):
            raise Wrong("this place does not exist")
        return value

    def clean_parts(self, value):
        return day_parts.clean(value, self.known_place)


def _with_stays(week, day, stays):
    """The parts of a day with all stays on it, and the id of the one on top. `week`: the normal week on this day."""
    parts = week[day.weekday()]
    home = day_parts.home_of(week) if stays else None
    on_top = None
    for stay in stays:
        with_stay = day_in(stay, day, parts, home)
        if with_stay is not None:
            parts, on_top = with_stay, stay["id"]
    return parts, on_top


def _change_weeks(change, first, days):
    """Other parts for some days of the normal week, from the day `first` on. A later normal week gets them too, and
    keeps its other days. The answer: since when the ones counted that had something else for the changed days."""
    weeks = change.all("place_week", "1 ORDER BY since")
    before = day_parts.week_on(weeks, first)
    new = _with_days(before, days)
    if new != before:
        change.put("place_week", {"since": str(first), "days": new})
    replaced = []
    for later in weeks:
        if later["since"] <= str(first):
            continue
        its_own = [days[n] is not None and later["days"][n] not in (before[n], days[n]) for n in DAYS_OF_THE_WEEK]
        if any(its_own):
            replaced.append(later["since"])
        before, last = later["days"], new
        new = _with_days(before, days)
        if new == last:
            change.drop("place_week", later["since"])
        elif new != before:
            change.put("place_week", {"since": later["since"], "days": new})
    return replaced


def _with_days(week, days):
    return [old if new is None else new for old, new in zip(week, days, strict=True)]

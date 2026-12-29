"""Places: where the person is on a day. A day has parts: [["00:00", place], ["13:00", place]].
Three layers say it: a normal week that repeats, above it the stays (stays.py), and above them one day that differs."""

from . import clock, day_parts
from .clock import MINUTES_OF_A_DAY, Wrong
from .stays import A_DAY, day_in

MOST_DAYS = 400


class PlacesPart:
    def places(self, start, end):
        """The parts of each day from start to the day before end. `own`: this day differs alone. `stay`: the stay that
        you see on this day."""
        weeks = self.store.all("place_week", order="since")
        rows = self.store.all("place_day", "day >= ? AND day < ?", (str(start), str(end)))
        own_parts = {row["day"]: row["parts"] for row in rows}
        stays = self.stays(start, end)
        known = {place["id"] for place in self.store.all("place")}
        found = {}
        for day in clock.days(start, end):
            is_own = str(day) in own_parts
            parts, stay = _with_stays(day_parts.week_on(weeks, day)[day.weekday()], day, stays)
            if is_own:
                parts, stay = own_parts[str(day)], None
            parts = [[begin, place if place in known else None] for begin, place in parts]
            if is_own or stay or any(place for _, place in parts):
                found[str(day)] = {"parts": parts, "own": is_own, **({"stay": stay} if stay else {})}
        return found

    def planned_places(self):
        """What differs from the normal week, from today on: the stays and the single days."""
        today = str(self.now().date())
        stays = self.store.all("stay", "last >= ?", (today,), order="first, last")
        days = self.store.all("place_day", "day >= ?", (today,), order="day")
        return {"stays": self.views_of_stays(stays), "days": days[:MOST_DAYS]}

    def day_without_exceptions(self, day, stays):
        """The parts of a day from the normal week and these stays, also when the day has places of its own."""
        return _with_stays(self.week(day)[day.weekday()], day, stays)[0]

    def set_places(self, day_names, parts, who):
        """Set the places of some days. `parts` None: the days follow the stays and the normal week again."""
        days = sorted({str(clock.to_day(name)) for name in day_names})[:MOST_DAYS]
        new = None if parts is None else self.clean_parts(parts)
        self._set_days(dict.fromkeys(days, new), who)

    def be_at(self, data, who):
        """Be at one place from `first` to `last`, all day or for some `hours`: {place, first, last, hours, weekdays}.
        One day changes only this day. More days are a stay, and that is the answer."""
        first = clock.to_day(data.get("first"))
        if str(first) != (data.get("last") or str(first)):
            return self.put_stay({name: value for name, value in data.items() if name != "id"}, who)
        there = self.places(first, first + A_DAY).get(str(first), {"parts": []})
        self._set_days({str(first): self.parts_with_place(there["parts"], first, data)}, who)
        return None

    def _set_days(self, parts_of_days, who):
        count = len(parts_of_days)
        with self.store.change(who, f"Places of {count} {'day' if count == 1 else 'days'}") as change:
            for day, parts in parts_of_days.items():
                if parts is None:
                    change.drop("place_day", day)
                else:
                    change.put("place_day", {"day": day, "parts": parts})

    def parts_with_place(self, parts, day, data):
        """The parts of a day with `place` in it: {place, hours}. Without `hours` it is all of the day."""
        place = data.get("place") or None
        if place and not self.store.get("place", place):
            raise Wrong("this place does not exist")
        if not data.get("hours"):
            return [[day_parts.MIDNIGHT, place]]
        begin, end = (clock.minutes_of(hour) for hour in data["hours"])
        return day_parts.at_place(parts, place, begin, end, home=day_parts.home_of(self.week(day)))

    def set_week(self, days, since, who, clear=(), stay=None):
        """The normal week from the week of `since` on. The weeks before it keep their places.
        The days in `clear` follow it again. `stay`: this one goes away, because it counts always now."""
        if len(days) != 7:
            raise Wrong("a week has seven days")
        first = str(clock.monday(clock.to_day(since)))
        with self.store.change(who, "Normal week of places") as change:
            for later in change.all("place_week", "since > ?", (first,)):
                change.drop("place_week", later["since"])
            change.put("place_week", {"since": first, "days": [self.clean_parts(parts) for parts in days]})
            for day in clear:
                change.drop("place_day", str(clock.to_day(day)))
            if stay:
                change.drop("stay", str(stay))

    def week(self, day):
        """The parts of the seven days of the normal week that counts on this day."""
        return day_parts.week_on(self.store.all("place_week", "since <= ?", (str(day),), "since"), day)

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

    def clean_parts(self, value):
        return day_parts.clean(value, lambda place: self.store.get("place", place))


def _with_stays(parts, day, stays):
    """The parts of a day with all stays on it, and the id of the one on top."""
    on_top = None
    for stay in stays:
        with_stay = day_in(stay, day, parts)
        if with_stay is not None:
            parts, on_top = with_stay, stay["id"]
    return parts, on_top

"""Places: where the person is on a day. A day has parts: [["00:00", place], ["13:00", place]].
A normal week repeats, and one day can differ."""

from . import clock
from .clock import MINUTES_OF_A_DAY, Wrong

MOST_DAYS = 400


def _parts_in_normal_week(weeks, day):
    """`weeks` is in the order of the day since when each one counts. The last one before `day` is the right one."""
    for week in reversed(weeks):
        if week["since"] <= str(day):
            return week["days"][day.weekday()]
    return []


def _spans(parts):
    """[(first minute, last minute, place)]: a part goes on until the next one starts."""
    begins = [clock.minutes_of(begin) for begin, _ in parts]
    ends = [*begins[1:], MINUTES_OF_A_DAY]
    return [(begin, end, place) for begin, end, (_, place) in zip(begins, ends, parts, strict=True)]


class PlacesPart:
    def places(self, start, end):
        """The parts of each day from start to the day before end, with `own`: this day differs from the normal week."""
        weeks = self.store.all("place_week", order="since")
        rows = self.store.all("place_day", "day >= ? AND day < ?", (str(start), str(end)))
        own_parts = {row["day"]: row["parts"] for row in rows}
        known = {place["id"] for place in self.store.all("place")}
        found = {}
        for day in clock.days(start, end):
            is_own = str(day) in own_parts
            parts = own_parts[str(day)] if is_own else _parts_in_normal_week(weeks, day)
            parts = [[begin, place if place in known else None] for begin, place in parts]
            has_place = any(place for _, place in parts)
            if has_place or is_own:
                found[str(day)] = {"parts": parts, "own": is_own}
        return found

    def set_places(self, day_names, parts, who):
        """Set the places of some days. `parts` None: the days follow the normal week again."""
        days = sorted({str(clock.to_day(name)) for name in day_names})[:MOST_DAYS]
        clean = None if parts is None else self._clean_parts(parts)
        with self.store.change(who, f"Places of {len(days)} {'day' if len(days) == 1 else 'days'}") as change:
            for day in days:
                if clean is None:
                    change.drop("place_day", day)
                else:
                    change.put("place_day", {"day": day, "parts": clean})

    def set_week(self, days, since, who, clear=()):
        """The normal week from the week of `since` on. The weeks before it keep their places.
        The days in `clear` follow it again."""
        if len(days) != 7:
            raise Wrong("a week has seven days")
        first = str(clock.monday(clock.to_day(since)))
        with self.store.change(who, "Normal week of places") as change:
            for later in change.all("place_week", "since > ?", (first,)):
                change.drop("place_week", later["since"])
            change.put("place_week", {"since": first, "days": [self._clean_parts(parts) for parts in days]})
            for day in clear:
                change.drop("place_day", str(clock.to_day(day)))

    def week(self, day):
        """The parts of the seven days of the normal week that counts on this day."""
        weeks = self.store.all("place_week", "since <= ?", (str(day),), "since DESC")
        return weeks[0]["days"] if weeks else [[] for _ in range(7)]

    def at_place(self, places, start, end, wanted):
        """Is one of the wanted places the place of the whole block? A day without a place says no."""
        parts = places.get(start[:10], {}).get("parts")
        if not parts:
            return False
        begin = clock.minutes_of(start[11:])
        ends_on_this_day = end[:10] == start[:10]
        finish = clock.minutes_of(end[11:]) if ends_on_this_day else MINUTES_OF_A_DAY
        during = [place for part_begin, part_end, place in _spans(parts) if part_begin < finish and part_end > begin]
        return all(place in wanted for place in during)

    def _clean_parts(self, value):
        parts = []
        last_minute = -1
        for begin, place in value or []:
            minute = clock.minutes_of(begin)
            if minute <= last_minute:
                raise Wrong("the parts of a day must be in order")
            if place and not self.store.get("place", place):
                raise Wrong("this place does not exist")
            parts.append([begin, place or None])
            last_minute = minute
        if parts and parts[0][0] != "00:00":
            parts.insert(0, ["00:00", None])
        return parts

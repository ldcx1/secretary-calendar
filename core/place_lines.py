"""Where the person is, as lines for another calendar: the feed and the copy in Google.

A stay is one line with its name, also when it lasts for some weeks. A day of its own in it has its own line."""

from . import clock, day_parts
from .day_parts import NO_PLACE
from .stays import A_DAY, places_in


def lines(cal, start, end, every_day=True, joins_days=True):
    """[{key, title, place, start, end}] in the order of the days, and `end` is the day after the last one.

    `every_day`: also the days of the normal week. Then a day without a line is a day without a place.
    `joins_days`: single days with the same places are one line. It ends with the week. So it begins on the same day
    when the window moves on, and keeps its key."""
    found = []
    for day, info, group in _days(cal, *_whole_lines(start, end, cal.stays(start, end))):
        title = group[1]
        is_wanted = title != NO_PLACE if every_day else info["own"] or "stay" in info
        if not is_wanted:
            continue
        before = found[-1] if found else {}
        goes_on = before.get("group") == group and before["end"] == str(day)
        if goes_on and (joins_days or "stay" in info):
            before["end"] = str(day + A_DAY)
        else:
            line = {"key": f"p:{day}", "title": title, "place": info["place"], "group": group}
            found.append({**line, "start": str(day), "end": str(day + A_DAY)})
    return [line for line in found if line["end"] > str(start) and line["start"] < str(end)]


def _days(cal, first, last):
    """(day, what is known about it, (its stay or its week, its title)) for each day with a place."""
    stays = {stay["id"]: stay for stay in cal.stays(first, last)}
    names = {place["id"]: place["name"] for place in cal.store.all("place")}
    for name, info in cal.places(first, last).items():
        day = clock.to_day(name)
        title = _title(info["parts"], stays.get(info.get("stay")), names)
        group = (info.get("stay") or clock.monday(day), title)
        yield day, {**info, "place": _only_place(info["parts"], names)}, group


def _whole_lines(start, end, stays):
    """The days to look at, so that no line is cut at the two ends."""
    first = min([clock.monday(start), *(clock.to_day(stay["first"]) for stay in stays)])
    last = max([clock.monday(end) + 7 * A_DAY, *(clock.to_day(stay["last"]) + A_DAY for stay in stays)])
    return first, last


def _title(parts, stay, names):
    """A stay at one place is this place, also on the day when the person arrives."""
    if stay and stay["name"]:
        return stay["name"]
    places = places_in(stay) if stay else ()
    if len(places) == 1 and all(len(day) == 1 for day in stay["week"] if day):
        return names.get(*places, NO_PLACE)
    return day_parts.words(parts, names)


def _only_place(parts, names):
    places = {names[place] for _, place in parts if place in names}
    return places.pop() if len(places) == 1 else ""

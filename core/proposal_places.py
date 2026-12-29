"""The line "stay" of a proposal: where the person will be, for one day or from a day to a day."""

from datetime import timedelta

from .agent_view import names_of
from .clock import Wrong, to_day
from .fields import COLORS
from .fields import line as one_line
from .quick_places import NAMES_OF_NO_PLACE
from .stays import days_of

GIVEN = ("first", "last", "hours", "weekdays", "name")
KEPT = ("first", "last", "begin", "end", "name", "week")
NOT_FOR_A_NEW_PLACE = ("red", "gray")


def check(cal, value):
    """{id, place, new_place, first, last, hours, weekdays, name, remove}. `id` changes a stay that is there."""
    old = cal.stored_stay(value["id"]) if value.get("id") else None
    before = old and _seen(cal, old)
    if value.get("remove"):
        if not old:
            raise Wrong("remove needs the id of a stay. calendar_show gives the ids")
        return {"stay": {"id": old["id"]}, "remove": True, "before": before, **before}
    given = {name: value[name] for name in GIVEN if value.get(name) is not None}
    given |= {"id": old["id"]} if old else {"last": given.get("last") or given.get("first")}
    new_place = one_line(value.get("new_place"), 80)
    if new_place and _ids_of_places(cal, new_place):
        new_place, value = "", {**value, "place": new_place}  # it is there already
    if value.get("place") or new_place:
        given["place"] = None if new_place else _id_of_place(cal, value["place"])
    stay = cal.new_stay(given)
    if to_day(stay["last"]) < cal.now().date():
        raise Wrong(f"{stay['last']} is in the past")
    line = {"stay": given, "before": before, **_seen(cal, stay)}
    if new_place:
        line |= {"new_place": new_place, "color": _free_color(cal), "title": f"{new_place} (a new place)"}
    return line


def _seen(cal, stay):
    """The stay as a line shows it: the end is the day after the last one, as in each block of whole days."""
    place = cal.store.get("place", cal.view_of_stay(stay)["place"])
    return {
        "title": cal.name_of_stay(stay),
        "start": stay["first"],
        "end": str(to_day(stay["last"]) + timedelta(days=1)),
        "color": place["color"] if place else "gray",
        "stored": {name: stay[name] for name in KEPT},
    }


def _ids_of_places(cal, given):
    wanted = str(given).strip().lower()
    return [key for key, name in names_of(cal, "place").items() if wanted in (key, name.lower())]


def _id_of_place(cal, given):
    if str(given).strip().lower() in NAMES_OF_NO_PLACE:
        return None
    found = _ids_of_places(cal, given)
    if len(found) > 1:
        raise Wrong(f"{len(found)} places have the name {one_line(given, 60)}. Give the id: {' or '.join(found)}")
    if not found:
        raise Wrong(
            f"no place has the name {one_line(given, 60)}. The places: {', '.join(names_of(cal, 'place').values())}. "
            "For another one use new_place with its name"
        )
    return found[0]


def warning(cal, line):
    """What is not good about it now: a proposal can wait for weeks."""
    stay = line["stored"]
    if line.get("remove"):
        return ""
    if to_day(stay["last"]) < cal.now().date():
        return "These days are over."
    own = cal.store.all("place_day", "day >= ? AND day <= ?", (stay["first"], stay["last"]))
    count = len({day["day"] for day in own} & days_of(stay))
    if not count:
        return ""
    is_one_day = stay["first"] == stay["last"] and "id" not in line["stay"]
    if is_one_day:
        return "This day has places of its own. They change."
    return "1 day in it keeps its own places." if count == 1 else f"{count} days in it keep their own places."


def use(cal, line, who):
    """Do it. The caller has an open change."""
    given = dict(line["stay"])
    if "id" in given and _seen(cal, cal.stored_stay(given["id"]))["stored"] != line["before"]["stored"]:
        raise Wrong("it was changed since")
    if line.get("remove"):
        cal.drop_stay(given["id"], who)
        return
    if line.get("new_place"):
        given["place"] = _made_place(cal, line["new_place"], who)
    if "id" in given:
        cal.put_stay(given, who)
    else:
        cal.be_at(given, who)


def _free_color(cal):
    used = {place["color"] for place in cal.store.all("place")}
    return next((color for color in COLORS if color not in used and color not in NOT_FOR_A_NEW_PLACE), "gray")


def _made_place(cal, name, who):
    """Two lines can name the same new place."""
    there = next((key for key, known in names_of(cal, "place").items() if known.lower() == name.lower()), None)
    return there or cal.put_simple("place", {"name": name, "color": _free_color(cal)}, who)["id"]

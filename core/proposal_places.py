"""The line "stay" of a proposal: where the person will be, for one day or from a day to a day."""

from datetime import timedelta

from .agent_view import names_of
from .clock import Wrong, to_day
from .fields import COLORS
from .fields import line as one_line
from .quick_places import NAMES_OF_NO_PLACE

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
    given |= {"last": given.get("last") or (old or given).get("last") or given.get("first")}
    new_place = one_line(value.get("new_place"), 80)
    if value.get("place") or new_place:
        given["place"] = None if new_place else _id_of_place(cal, value["place"])
    elif old and "hours" in given:
        given["place"] = cal.view_of_stay(old)["place"]
    stay = cal.new_stay({**given, **({"id": old["id"]} if old else {})})
    if to_day(stay["last"]) < cal.now().date():
        raise Wrong(f"{stay['last']} is in the past")
    line = {"stay": given | ({"id": old["id"]} if old else {}), "before": before, **_seen(cal, stay)}
    if new_place:
        line |= {"new_place": new_place, "color": _free_color(cal), "title": f"{new_place} (a new place)"}
    return line | {"warn": _days_that_stay(cal, stay)}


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


def _id_of_place(cal, given):
    places = names_of(cal, "place")
    wanted = str(given).strip().lower()
    if wanted in NAMES_OF_NO_PLACE:
        return None
    found = next((key for key, name in places.items() if wanted in (key, name.lower())), None)
    if not found:
        raise Wrong(
            f"no place has the name {one_line(given, 60)}. The places: {', '.join(places.values())}. "
            "For another one use new_place with its name"
        )
    return found


def _days_that_stay(cal, stay):
    if stay["first"] == stay["last"]:
        return ""
    days = cal.store.all("place_day", "day >= ? AND day <= ?", (stay["first"], stay["last"]))
    if not days:
        return ""
    return "1 day in it keeps its own places." if len(days) == 1 else f"{len(days)} days in it keep their own places."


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

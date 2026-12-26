"""Small pieces of the calendar as an agent and a model read them."""


def names_of(cal, table):
    """{id: name} of the lists or of the places."""
    return {row["id"]: row["name"] for row in cal.store.all(table)}


def places_of_day(room, day):
    """["Home from 00:00", "Office from 09:00"]. `room` is the free time of some days (planner.py)."""
    parts = (room.places.get(str(day)) or {}).get("parts") or []
    return [f"{room.names[place]} from {begin}" for begin, place in parts if place]


def without_none(entry):
    return {field: value for field, value in entry.items() if value is not None}

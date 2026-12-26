"""The special days of the calendar: how an item becomes one, and the cards of the ones that still come.
special.py has the rules of each type."""

from datetime import timedelta

from . import clock, limits, special
from .clock import Wrong


def special_block(row, day):
    """It stands at the top of its day and takes no time."""
    _, usual_color = special.TYPES[row["special"]["type"]]
    return {
        "id": f"i:{row['id']}:{day}",
        "owner": f"item:{row['id']}",
        "key": None,
        "kind": "special",
        "title": row["title"],
        "start": str(day),
        "end": str(day + timedelta(days=1)),
        "all_day": True,
        "state": "open",
        "list_id": row["list_id"],
        "color": row["color"] or usual_color,
        "priority": 0,
        "tags": row["tags"],
        "repeat": False,
        "moved": False,
        "note": bool(row["note"]),
        "place_id": None,
        "steps": [0, 0],
        "work": row["work"],
        "tz": None,
        "by": row["created_by"],
        "pinned": bool(row["pinned"]),
        "special": special.shown(row, day),
    }


class SpecialDaysPart:
    def special_fields(self, data, old):
        """The fields of a special day. Only a countdown has a start of its own, with or without an hour."""
        if data.get("rrule"):
            raise Wrong("a special day comes back by its type, not by a repeat")
        details = special.clean(data.get("special") or {}, old.get("special"), data.get("start"))
        fields = {"special": details, "rrule": None, "parent_id": None, "state": "open", "minutes": None}
        if details["type"] == "countdown":
            return {**fields, **self._countdown_times(data, old)}
        if old.get("special") == details:
            first = clock.to_day(old["start"])
        else:
            first = special.first_day(details, self.now().date())
        return {**fields, "start": str(first), "end": str(first + timedelta(days=1)), "all_day": 1}

    def _countdown_times(self, data, old):
        was_countdown = old.get("special") and old["special"]["type"] == "countdown"
        old_start = old["start"] if was_countdown else None
        start = data.get("start", old_start)
        if not start:
            raise Wrong("a countdown needs a day")
        return self.item_times({"start": start}, {}, {"minutes": 1})

    def look_special(self, data):
        """What a form shows while you write: the next day of these fields and the age on it, or what is wrong."""
        try:
            row = {"kind": "special", **self.special_fields(data, {})}
        except Wrong as wrong:
            return {"wrong": str(wrong)}
        day = special.coming(row, self.now().date())
        return {
            "day": day and str(day),
            "years": day and special.years(row["special"], day),
            "words": special.words(row),
        }

    def specials(self):
        """All special days that still come, each with its next day. The nearest one is first."""
        today = self.now().date()
        cards = []
        for row in filter(limits.fits, self.store.all("item", "kind = 'special' AND deleted_at IS NULL")):
            day = special.coming(row, today)
            if day:
                cards.append({**special_block(row, day), "words": special.words(row), "text": row["note"] or ""})

        def nearest_first(card):
            day = clock.to_day(card["start"])
            is_over = day < today
            return is_over, abs((day - today).days), card["title"].lower()

        return sorted(cards, key=nearest_first)

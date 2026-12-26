"""What went to a later day. It comes from the list of changes of the calendar (store.py)."""

import json

# A change with such a title is no wish to do something later.
# A new kind of title that moves things by itself must be added here.
NOT_BY_HAND = ("Undo: %", "Add: %", "Proposal: %", "Focus%", "Done: %", "Import of %")


def read_moves(facts):
    """[{owner, when, from, to}, ...], at most one for each thing and day. What you took back with "undo" is not in
    it."""
    moves = {}
    for change in _changes_by_hand(facts.cal):
        when = str(facts.day_of_stamp(change["at"]))
        for table, id_, before, after in json.loads(change["rows"]):
            if table != "item" or not _went_later(before, after):
                continue
            owner = f"item:{id_}"
            move = moves.setdefault((owner, when), {"owner": owner, "when": when, "from": before["start"][:10]})
            move["to"] = after["start"][:10]
    return list(moves.values())


def _changes_by_hand(cal):
    """One after the other: all of them together can be large."""
    with cal.store.open() as db:
        yield from db.execute(
            "SELECT at, rows FROM change WHERE undone_at IS NULL AND rows != '[]'"
            + " AND title NOT LIKE ?" * len(NOT_BY_HAND)
            + " ORDER BY id",
            NOT_BY_HAND,
        )


def _went_later(before, after):
    if not before or not after or before.get("rrule"):
        return False
    old, new = before.get("start"), after.get("start")
    return bool(old and new) and new[:10] > old[:10]


def moves_since(facts):
    """The first day that the list of changes knows."""
    with facts.cal.store.open() as db:
        first = db.execute("SELECT min(at) FROM change").fetchone()[0]
    return str(facts.day_of_stamp(first)) if first else None

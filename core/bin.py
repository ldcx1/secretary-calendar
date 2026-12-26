"""The bin: an item that is removed waits there until the bin is emptied."""

from . import clock, repeat
from .clock import Wrong
from .repeated_items import occurrence_of


def _put_into_bin(change, item_id):
    """The item and all that is below it, with the same `deleted_at`: `restore` knows by it what belongs together."""
    now = clock.stamp()
    waiting = [item_id]
    while waiting:
        one = waiting.pop()
        change.put("item", {"id": one, "deleted_at": now})
        waiting += [subtask["id"] for subtask in change.all("item", "parent_id = ? AND deleted_at IS NULL", (one,))]


class BinPart:
    def remove(self, key, who, day=None, scope="all"):
        """Put an item into the bin. For a repeated item: one day, this and the following days, or all."""
        old = self.stored_item(key)
        with self.store.change(who, f"Remove: {old['title']}") as change:
            is_a_day = old["rrule"] and day
            if is_a_day and scope == "one":
                clock.to_day(day)
                change.put("occ", {**occurrence_of(change, key, day), "state": "gone"})
            elif is_a_day and scope == "following" and day > old["start"][:10]:
                first = clock.to_day(old["start"][:10])
                rule_before, _ = repeat.split(old["rrule"], first, clock.to_day(day))
                change.put("item", {"id": key, "rrule": rule_before})
            else:
                _put_into_bin(change, key)

    def restore(self, key, who):
        """Take an item out of the bin, and the subtasks that went into it at the same time."""
        old = self.store.get("item", key)
        if not old or not old["deleted_at"]:
            raise Wrong("this task is not in the bin")
        with self.store.change(who, f"Out of the bin: {old['title']}") as change:
            waiting = [key]
            while waiting:
                one = waiting.pop()
                change.put("item", {"id": one, "deleted_at": None})
                waiting += [
                    subtask["id"]
                    for subtask in change.all("item", "parent_id = ? AND deleted_at = ?", (one, old["deleted_at"]))
                ]

    def bin(self):
        rows = self.store.all("item", "deleted_at IS NOT NULL", order="deleted_at DESC LIMIT 200")
        shown = ("id", "title", "kind", "list_id", "deleted_at", "start")
        return [{name: row[name] for name in shown} for row in rows]

    def empty_bin(self, who):
        with self.store.change(who, "Empty the bin") as change:
            for item in change.all("item", "deleted_at IS NOT NULL"):
                for occurrence in change.all("occ", "owner = ?", (f"item:{item['id']}",)):
                    change.drop("occ", occurrence["id"])
                change.drop("item", item["id"])

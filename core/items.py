"""Items: tasks, events, notes, special days. How they are made, read, changed and copied."""

from . import clock, limits
from .clock import MINUTES_OF_A_DAY, Wrong
from .fields import id_of_new, line
from .item_fields import length
from .store import new_id


def look_name(work):
    """The name of a task that says: look at this card. The card is on the board of the agents."""
    return line(f"Look at: {work['title']}")


def title_outside(row):
    """A title as it leaves the calendar (feed, Google, reminder). The title of a card stays here: it comes from an
    agent, not from the owner."""
    work = row["work"] or {}
    if work.get("title") and row["title"] == look_name(work):
        return "Look at a card"
    return row["title"]


def save_item(change, old, clean, who):
    """Write the changed fields, and the ones that must follow them."""
    if all(old[name] == value for name, value in clean.items()):
        return
    row = {**old, **clean}
    if {"start", "end", "rrule"} & clean.keys():
        limits.check(row)
    follow = {}
    if not row.get("start"):
        if row.get("rrule"):
            follow["rrule"] = None
        if row["kind"] == "event":
            follow["kind"] = "task"
    has_new_hours = clean.get("start") and not row["all_day"]
    if has_new_hours and row.get("minutes") and "minutes" not in clean:
        follow["minutes"] = min(MINUTES_OF_A_DAY, length(row))
    now = {"updated_by": who, "updated_at": clock.stamp()}
    change.put("item", {"id": old["id"], **clean, **follow, **now})


def _child(subtask):
    return {
        "id": subtask["id"],
        "title": subtask["title"],
        "state": subtask["state"],
        "start": subtask["start"],
        "minutes": length(subtask),
    }


class ItemsPart:
    def add(self, data, who):
        key = id_of_new(data)
        fields = {name: value for name, value in data.items() if name != "new_id"}
        if self.store.get("item", key):
            return self.change(key, fields, who)
        row = {**self.new_row(fields, who), "id": key}
        self.room_for("item")
        with self.store.change(who, f"Add: {row['title']}") as change:
            change.put("item", row)
        return self.item(row["id"])

    def item(self, key, day=None):
        """An item, or with `day` that day of a repeat, with the fields that were changed only there."""
        row = self.stored_item(key)
        if day and row["rrule"]:
            occurrence = self.store.get("occ", f"{key}|{day}") or {}
            row = {**row, **(occurrence.get("patch") or {})}
        parent = row["parent_id"] and self.store.get("item", row["parent_id"])
        if parent and parent["deleted_at"]:
            parent = None
        return {
            **row,
            "parent": parent["title"] if parent else None,
            "outside": (title_outside(row), title_outside(parent) if parent else None),
            "parent_list": parent["list_id"] if parent else None,
            "children": [_child(subtask) for subtask in self.below(key)],
        }

    def stored_item(self, key):
        """The row of an item, also of one in the bin."""
        row = self.store.get("item", key)
        if not row:
            raise Wrong("this task is not there any more")
        return row

    def present_item(self, key):
        """The row of an item that is not in the bin."""
        row = self.stored_item(key)
        if row["deleted_at"]:
            raise Wrong("this task is not there any more")
        return row

    def below(self, key):
        """The subtasks of a task, in their order."""
        return self.store.all("item", "parent_id = ? AND deleted_at IS NULL", (key,), "ord, created_at")

    def change(self, key, data, who, day=None, scope="one"):
        """Change an item. For a repeated item, `day` is the occurrence and `scope` says what changes:
        one (only this day), following (this day and all after it), all."""
        old = self.present_item(key)
        clean = self.clean_item(data, old)
        if old["rrule"] and day:
            return self.change_repeat(old, clean, who, day, scope)
        with self.store.change(who, f"Change: {clean.get('title', old['title'])}") as change:
            save_item(change, old, clean, who)
        return self.item(key)

    def tick(self, key, step_id, done, who, day=None):
        """One step is done, or open again. A step of a repeated task is done only on this day."""
        steps = self.item(key, day)["checklist"] or []
        name = next((step["text"] for step in steps if step["id"] == step_id), None)
        if name is None:
            raise Wrong("this step is not there any more")
        with self.store.change(who, f"{'Done' if done else 'Open again'}: {name}"):
            row = self.item(key, day)  # another step can be ticked since the first look
            steps = [{**step, "done": bool(done)} if step["id"] == step_id else step for step in row["checklist"] or []]
            self.change(key, {"checklist": steps}, who, day if row["rrule"] else None)

    def copy(self, key, who, start=None):
        old = self.stored_item(key)
        row = {
            **old,
            "id": new_id(),
            "title": title_outside(old),  # without its card, nobody knows any more that the title is not the owner's
            "state": "open",
            "done_at": None,
            "source": None,
            "rrule": None,
            "work": None,
            "created_by": who,
            "created_at": clock.stamp(),
            "deleted_at": None,
        }
        if start:
            row.update(self.item_times({"start": start}, {}, {**row, "minutes": length(old)}))
        with self.store.change(who, f"Copy: {old['title']}") as change:
            change.put("item", row)
        return self.item(row["id"])

    def order(self, ids, who, title="New order"):
        with self.store.change(who, title) as change:
            for position, key in enumerate(ids[:1000]):
                if change.stored("item", key):
                    change.put("item", {"id": key, "ord": position})

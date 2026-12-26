"""Done, open again, or "won't do"."""

from . import clock, repeat
from .clock import Wrong
from .fields import one_of
from .repeated_items import check_day, occurrence_of
from .store import new_id

STATES = ("open", "done", "wont")
OPEN_SUBTASKS = "parent_id = ? AND state = 'open' AND deleted_at IS NULL AND rrule IS NULL"
IN_WORDS = {"done": "Done", "open": "Open again", "wont": "Won't do"}


def _day_after_done(rule, today):
    """The next day of a repeat that counts from the day when it is done, or None at its end."""
    if rule["count"] == 1:
        return None
    day = repeat.next_after({**rule, "count": None}, today, today)
    is_over = day and rule["until"] and day > rule["until"]
    return None if is_over else day


def _finish_and_start_again(change, old, state, done_at, today):
    """For "three days after it is done": the finished one stays as a copy, and the task moves on."""
    change.put("item", {**old, "id": new_id(), "rrule": None, "state": state, "done_at": done_at, "source": None})
    rule = repeat.read(old["rrule"])
    next_day = _day_after_done(rule, today)
    if not next_day:
        change.put("item", {"id": old["id"], "deleted_at": clock.stamp()})
        return
    times_left = rule["count"] - 1 if rule["count"] else None
    open_steps = [{**step, "done": False} for step in old["checklist"] or []]
    next_times = clock.move_days(old, old["start"][:10], str(next_day))
    rule_left = repeat.write({**rule, "count": times_left})
    change.put("item", {"id": old["id"], "rrule": rule_left, "checklist": open_steps, **next_times})


def _set_state_of_a_day(change, item, day, state, done_at):
    check_day(item, day or "", change.get("occ", f"{item['id']}|{day}"))
    stored_state = "skipped" if state == "wont" else state
    change.put("occ", {**occurrence_of(change, item["id"], day), "state": stored_state, "done_at": done_at})


def open_below(store, item_id):
    """All open tasks below it, on each level: they are done together with it. `store`: the data, or an open change."""
    found = []
    parents = [item_id]
    while parents:
        subtasks = store.all("item", OPEN_SUBTASKS, (parents.pop(),))
        parents += [subtask["id"] for subtask in subtasks]
        found += subtasks
    return found


class ItemStatesPart:
    def set_state(self, key, state, who, day=None):
        """A day of a repeated task is done alone. The answer is the number of subtasks that became done with it."""
        one_of(state, STATES, "state")
        old = self.present_item(key)
        if old["kind"] == "special":
            raise Wrong(f"{old['title']} is a special day. It cannot be done")
        starts_again = old["rrule"] and old["after_done"] and state != "open"
        if starts_again and day and day < old["start"][:10]:
            return 0  # The second of two quick clicks: this round is over, and the task stands on its next day.
        now = self.now()
        done_at = None if state == "open" else clock.wall(now)
        with self.store.change(who, f"{IN_WORDS[state]}: {old['title']}") as change:
            if starts_again:
                _finish_and_start_again(change, old, state, done_at, now.date())
            elif old["rrule"]:
                _set_state_of_a_day(change, old, day, state, done_at)
            else:
                updated = {"updated_by": who, "updated_at": clock.stamp()}
                change.put("item", {"id": key, "state": state, "done_at": done_at, **updated})
                if state == "done":
                    below = open_below(change, key)
                    for subtask in below:
                        change.put("item", {"id": subtask["id"], "state": "done", "done_at": done_at})
                    change.subtasks_done += len(below)
                    return len(below)
        return 0

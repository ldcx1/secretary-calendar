"""Changes of a repeated item: only one day, this day and all after it, or all days.

The table `occ` holds only the days that differ from the plan: another time, other fields (`patch`), done, skipped,
gone."""

from datetime import timedelta

from . import clock, repeat
from .clock import Wrong
from .fields import one_of
from .items import save_item
from .store import new_id

SCOPES = {"one": "one day of", "following": "the following of", "all": "all of"}


def occurrence_of(change, item_id, day):
    """What is stored for one day of a repeat, or a new row that says: as planned."""
    key = f"{item_id}|{day}"
    planned = {"id": key, "owner": f"item:{item_id}", "key": day, "state": "open", "patch": {}}
    return change.get("occ", key) or planned


def on_day(row, day, occurrence):
    """A repeated item as it is on one of its days. `occurrence`: what differs from the plan, or None."""
    occurrence = occurrence or {}
    if occurrence.get("start"):
        times = {"start": occurrence["start"], "end": occurrence["end"]}
    else:
        times = clock.move_days(row, row["start"][:10], day)
    all_day = int(clock.is_day(times["start"]))
    return {**row, **(occurrence.get("patch") or {}), **times, "all_day": all_day}


def check_day(row, day, occurrence=None):
    """Stop when the task has no such day. `occurrence`: what is stored for it, for example from before a new rule."""
    first = clock.to_day(row["start"][:10])
    asked = clock.to_day(day)
    if not occurrence and not repeat.dates(row["rrule"], first, asked, asked + timedelta(days=1)):
        raise Wrong(f"{row['title']} does not repeat on this day")


def _change_one_day(change, old, clean, day):
    if clean.get("rrule", old["rrule"]) != old["rrule"]:
        raise Wrong("a repeat changes for all days, or for the following days")
    occurrence = occurrence_of(change, old["id"], day)
    times = {name: clean[name] for name in ("start", "end") if name in clean}
    of_the_repeat = ("start", "end", "all_day", "rrule", "after_done")
    patch = {name: value for name, value in clean.items() if name not in of_the_repeat}
    change.put("occ", {**occurrence, **times, "patch": {**(occurrence["patch"] or {}), **patch}})


def _split_before(change, old, day, who):
    """End the repeat before this day, and give a new item that goes on from it."""
    first = old["start"][:10]
    rule_before, rule_after = repeat.split(old["rrule"], clock.to_day(first), clock.to_day(day))
    save_item(change, old, {"rrule": rule_before}, who)
    new = {
        **old,
        **clock.move_days(old, first, day),
        "id": new_id(),
        "rrule": rule_after,
        "created_at": clock.stamp(),
    }
    change.put("item", new)
    return new


def _distance(clean, day):
    """How many days later the new start is. 0: the change has no new start, or it is on the same day."""
    if "start" not in clean:
        return 0
    if not clean["start"]:
        raise Wrong("a repeat needs a day")
    return (clock.to_day(clean["start"][:10]) - clock.to_day(day)).days


def _move_all_days(item, clean, distance):
    """`clean` has the new times of one day. Give the times of the first day, and the rule that moves with it."""
    first = clock.to_day(item["start"][:10]) + timedelta(days=distance)
    moved = {**clean, **clock.move_days(clean, clean["start"][:10], str(first))}
    if "rrule" not in clean:
        moved["rrule"] = repeat.shift(item["rrule"], distance)
        if moved["rrule"] is None:
            raise Wrong("this repeat names fixed days. Change the repeat, or move only this day")
    return moved


def _carry_over(change, occurrences, item_id, distance, has_new_times):
    """The days that differ from the plan go with their repeat. A new time for all days counts also for them."""
    for occurrence in occurrences:  # all of them first: the new name of one can be the old name of another
        change.drop("occ", occurrence["id"])
    for occurrence in occurrences:
        day = str(clock.to_day(occurrence["key"]) + timedelta(days=distance))
        row = {**occurrence, "id": f"{item_id}|{day}", "owner": f"item:{item_id}", "key": day}
        if has_new_times and occurrence["state"] == "open":
            row.update(start=None, end=None)
        change.put("occ", row)


class RepeatedItemsPart:
    def change_repeat(self, old, clean, who, day, scope):
        one_of(scope, SCOPES, "scope")
        check_day(old, day)
        is_first_day = day == old["start"][:10]
        if scope == "following" and is_first_day:
            scope = "all"
        with self.store.change(who, f"Change {SCOPES[scope]}: {old['title']}") as change:
            if scope == "one":
                _change_one_day(change, old, clean, day)
                return self.item(old["id"], day)
            item = old
            occurrences = change.all("occ", "owner = ?", (f"item:{old['id']}",))
            if scope == "following":
                item = _split_before(change, old, day, who)
                occurrences = [occurrence for occurrence in occurrences if occurrence["key"] >= day]
            distance = _distance(clean, day)
            has_new_times = "start" in clean
            if has_new_times:
                clean = _move_all_days(item, clean, distance)
            save_item(change, item, clean, who)
            _carry_over(change, occurrences, item["id"], distance, has_new_times)
        return self.item(item["id"])

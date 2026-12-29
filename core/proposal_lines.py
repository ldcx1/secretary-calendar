"""One line of a proposal (propose.py): is this change possible, and what is there before it?"""

from datetime import timedelta

from . import clock, proposal_places, special
from .clock import MINUTES_OF_A_DAY, Wrong
from .fields import body, note_with, number, tags
from .fields import line as one_line
from .item_fields import PRIORITIES
from .item_states import open_below
from .repeated_items import check_day
from .store import new_id

CAN_EDIT = ("title", "note", "tags", "minutes", "priority", "steps", "special", "add_to_note")
CAN_ADD = (
    "title",
    "kind",
    "note",
    "tags",
    "minutes",
    "priority",
    "start",
    "end",
    "all_day",
    "list_id",
    "parent_id",
    "checklist",
    "special",
)
MOST_BELOW = 100  # subtasks that one "done" closes: the person must see them all
NAMES_FOR_AN_AGENT = {"list_id": "list", "checklist": "steps"}  # tools.py translates them back


def stored_before(cal, owner, key):
    """The stored task or habit, and its time and state: {"start", "end", "state"}. `key`: the day of a repeat."""
    kind, _, name = owner.partition(":")
    if kind not in ("item", "habit"):
        raise Wrong('owner must be "item:<id>" or "habit:<id>"')
    row = cal.store.get(kind, name)
    if not row or row.get("deleted_at"):
        raise Wrong("this task or habit is not there")
    if key and not isinstance(key, str):
        raise Wrong("key must be the day, for example 2026-12-28")
    block = _habit_on(cal, row, key) if kind == "habit" else _item_on(cal, row, key)
    return row, block


def _habit_on(cal, habit, key):
    block = None
    if key and key != "new":
        day = clock.to_day(key[:10])
        blocks = cal.habit_blocks(day - timedelta(days=1), day + timedelta(days=2), [habit])
        block = next((block for block in blocks if block["key"] == key), None)
        is_only_a_day = key == str(day)
        if not block and not is_only_a_day:
            raise Wrong(f"{habit['name']} has no block with this key")
    if not block:
        return {"start": None, "end": None, "state": "open"}
    return {"start": block["start"], "end": block["end"], "state": block["state"]}


def _item_on(cal, item, key):
    start, end = item["start"], item["end"]
    this_day = cal.store.get("occ", f"{item['id']}|{key}") if key else None
    if key:
        if not item["rrule"]:
            raise Wrong(f"{item['title']} does not repeat, so it has no key")
        check_day(item, key, this_day)
        usual = clock.move_days(item, item["start"][:10], key)
        start, end = usual["start"], usual["end"]
    if this_day and this_day["start"]:
        start, end = this_day["start"], this_day["end"]
    has_hour = start and len(start) > 10
    if has_hour and item["tz"]:
        start, end = move_to_zone(start, end, item["tz"], cal.zone)
    return {"start": start, "end": end, "state": (this_day or item)["state"]}


def move_to_zone(start, end, source, target):
    if source == target:
        return start, end
    return tuple(clock.wall(clock.move(clock.to_wall(moment), source, target)) for moment in (start, end))


def check(cal, value):
    """Read one line from outside. It gives a clean line with `before`, or stops with the reason."""
    if not isinstance(value, dict):
        raise Wrong("a line must be an object")
    line = {"id": new_id(), "do": value.get("do"), "why": one_line(value.get("why"), 240), "state": "open", "warn": ""}
    match line["do"]:
        case "place" | "edit" | "done":
            return line | _check_change(cal, value)
        case "add":
            return line | _check_new_item(cal, value.get("item"))
        case "order":
            return line | _check_order(cal, value.get("ids"))
        case "stay":
            return line | proposal_places.check(cal, value)
    raise Wrong("do must be place, edit, add, done, order or stay")


def _check_change(cal, value):
    """The change of a task or habit that is there."""
    owner = str(value.get("owner", ""))
    key = value.get("key") or None
    row, old = stored_before(cal, owner, key)
    title = _title(row)
    if not key and (is_habit(row) or row["rrule"]):
        raise Wrong(f"this {'habit' if is_habit(row) else 'task'} repeats: name the day (key)")
    if old["state"] not in ("open", None):
        raise Wrong(f"{title}: this is done already")
    if _is_special(row) and value["do"] != "edit":
        raise Wrong(f"{title} is a special day: it has no hour and cannot be done. Use edit")
    color = row["color"] or _color_of_list(cal, row) or "gray"
    line = {"owner": owner, "key": key, "title": title, "before": old, "color": color}
    match value["do"]:
        case "place":
            return line | _check_place(cal, value, row, old)
        case "edit":
            return line | _check_edit(cal, value.get("set"), row, old)
    return line | _check_done(cal, row)


def is_habit(row):
    return "plans" in row


def title_now(cal, line):
    """The name of the task or habit of a line. When it is not there any more: the name that it had."""
    kind, _, name = line["owner"].partition(":")
    row = cal.store.get(kind, name)
    return _title(row) if row else line["title"]


def _is_special(row):
    return not is_habit(row) and row["kind"] == "special"


def _title(row):
    return row["name"] if is_habit(row) else row["title"]


def _color_of_list(cal, item):
    found = cal.store.get("list", item["list_id"])
    return found and found["color"]


def _check_done(cal, row):
    """The open tasks below it, which are done with it. A task that repeats closes only its day."""
    if is_habit(row) or row["rrule"]:
        return {}
    below = [{"id": subtask["id"], "title": subtask["title"]} for subtask in open_below(cal.store, row["id"])]
    if len(below) > MOST_BELOW:
        raise Wrong(f"{row['title']}: more than {MOST_BELOW} open tasks are below it. Only the person can close it")
    return {"below": below} if below else {}


def _check_place(cal, value, row, old):
    begin = clock.to_wall(value.get("start"))
    if clock.is_day(value["start"]):
        raise Wrong(f"{_title(row)}: a day and an hour are needed ({value['start']}T15:00)")
    if value.get("end"):
        end = clock.to_wall(value["end"])
    elif value.get("minutes"):
        end = begin + timedelta(minutes=number(value["minutes"], 1, 1440, "minutes"))
    else:
        end = begin + timedelta(minutes=_length(cal, row, old, begin.date()))
    if not timedelta(minutes=1) <= end - begin <= timedelta(days=1):
        raise Wrong("a block has 1 minute to 24 hours")
    if begin < cal.now() - timedelta(minutes=1):
        raise Wrong(f"{_title(row)}: {clock.wall(begin)} is in the past")
    if begin > cal.now() + timedelta(days=400):
        raise Wrong(f"{_title(row)}: this is too far away")
    start, end = _in_real_hours(cal, clock.wall(begin), clock.wall(end))
    line = {"start": start, "end": end}
    if not is_habit(row) and row["kind"] == "event":
        line["warn"] = "This is an event. Other people may be there."
    return line


def _in_real_hours(cal, start, end):
    """An hour that the clock leaves out in spring is one hour later in the calendar, so it is in the line too."""
    return clock.both(start, end, cal.zone, cal.zone)


def _length(cal, row, old, day):
    """The minutes that the block has, or else the ones of the habit or of the task."""
    block = {**old, "all_day": len(old["start"] or "") == 10}
    if is_habit(row):
        return cal.length(block) or plan_of(cal, row, day)["minutes"]
    return cal.length({**block, "minutes": row["minutes"]}) or cal.usual(row["list_id"])


def plan_of(cal, habit, day):
    """The plan of a habit on this day. Before its first day it is the newest plan."""
    return cal.plan_on(habit, day) or habit["plans"][-1]


def _check_edit(cal, new, row, old):
    if is_habit(row):
        raise Wrong("only tasks can be edited here")
    if not isinstance(new, dict) or not new or set(new) - set(CAN_EDIT):
        raise Wrong(f"set needs some of: {', '.join(CAN_EDIT)}")
    fields = _clean_fields(cal, new, row)
    changed = {name: value for name, value in fields.items() if value != row.get(name) and value != []}
    if not changed:
        raise Wrong(f"{row['title']}: nothing changes")
    stored = {name: row[name] for name in changed if name in row}
    steps = [step["text"] for step in row["checklist"] or []]
    line = {"set": changed, "before": {**old, **stored, "steps": steps}}
    if "special" in fields:
        line["when"] = [special.words_with_type(row), special.words_with_type({**row, **fields})]
    return line


def _clean_fields(cal, new, row):
    fields = _clean_note(new, row)
    if new.get("title"):
        fields["title"] = one_line(new["title"], 200)
        if not fields["title"]:
            raise Wrong(f"{row['title']}: the new title has no letter that a person can see")
    if new.get("special"):
        fields.update(_special_fields(cal, new["special"], row))
    if new.get("tags") is not None:
        fields["tags"] = tags(new["tags"])[:10]
    if new.get("minutes"):
        if row["start"] and not row["all_day"]:
            raise Wrong(f"{row['title']} has an hour: use place with its start and the new minutes")
        fields["minutes"] = number(new["minutes"], 1, MINUTES_OF_A_DAY, "minutes")
    if new.get("priority") is not None:
        fields["priority"] = _priority(new["priority"])
    if new.get("steps"):
        fields["steps"] = _new_steps(new["steps"], row)
    return fields


def _clean_note(new, row):
    """A new text in the place of the note, or one more line below it."""
    added = body(new.get("add_to_note"), 1000)
    if new.get("note") is None:
        if not added:
            return {}
        note_with(row["note"], added)
        return {"add_to_note": added}
    if added:
        raise Wrong("give note or add_to_note, not both")
    if _is_special(row):  # what you wrote about a person is never replaced
        raise Wrong(f"{row['title']}: the details of a special day are only added to. Use add_to_note")
    return {"note": body(new["note"], 8000)}


def _special_fields(cal, given, row):
    """The new type or day of a special day. Its start stands beside the other fields, as the calendar wants it."""
    if not _is_special(row):
        raise Wrong("only a special day has special")
    given = dict(given) if isinstance(given, dict) else {}
    start = {"start": given.pop("start")} if "start" in given else {}
    fields = cal.special_fields({**start, "special": given}, row)
    return {name: fields[name] for name in ("special", "start", "end", "all_day")}


def _priority(value):
    priority = number(value, 0, 5, "priority")
    if priority not in PRIORITIES:
        raise Wrong("priority is 0, 1, 3 or 5")
    return priority


def _new_steps(steps, row):
    if not isinstance(steps, list):
        raise Wrong("steps must be a list of texts")
    there = {step["text"].lower() for step in row["checklist"] or []}
    texts = dict.fromkeys(one_line(step, 200) for step in steps[:20])
    return [text for text in texts if text and text.lower() not in there]


def _check_new_item(cal, item):
    if not isinstance(item, dict):
        raise Wrong("item must be an object with a title")
    unknown = sorted(set(item) - set(CAN_ADD))
    if unknown:
        known = [NAMES_FOR_AN_AGENT.get(name, name) for name in CAN_ADD]
        raise Wrong(f"item cannot have {one_line(', '.join(unknown), 120)}. It can have: {', '.join(known)}")
    row = cal.new_row(item, "check")
    filled = [name for name in CAN_ADD if name in ("title", "kind") or row.get(name) not in (None, [], "", 0)]
    line = {"item": {name: row[name] for name in filled}, "title": row["title"]}
    if row.get("parent_id"):
        line["parent"] = cal.store.get("item", row["parent_id"])["title"]
    if row["kind"] != "special":
        start, end = row.get("start"), row.get("end")
        if start and not row["all_day"]:
            start, end = _in_real_hours(cal, start, end)
        return line | {"start": start, "end": end, "color": _color_of_list(cal, row) or "gray"}
    # The day that you see is the next one, not the first one.
    day = special.coming(row, cal.now().date())
    if not day:
        raise Wrong(f"{row['title']}: this day is over")
    _, color = special.TYPES[row["special"]["type"]]
    end = str(day + timedelta(days=1))
    return line | {"start": str(day), "end": end, "color": color, "when": [None, special.words_with_type(row)]}


def _check_order(cal, ids):
    found = [cal.store.get("item", key) for key in dict.fromkeys(map(str, ids or []))]
    items = [item for item in found if item]
    if len(items) < 2:
        raise Wrong("an order needs two tasks or more")
    return {
        "ids": [item["id"] for item in items[:200]],
        "titles": [item["title"] for item in items[:20]],
        "title": "New order",
        "color": "gray",
    }

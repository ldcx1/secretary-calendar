"""What the button of a card does. A new time is always a proposal. A new length or a new gap is one change with an
undo."""

import math
from datetime import timedelta

from .. import clock, planner, propose
from ..clock import Wrong
from ..room import Room
from .facts import Facts, part_of_day
from .findings import findings
from .words import duration

DAYS_AHEAD = 8
DAYS_AHEAD_FOR_A_PLACE = 21
FOCUS_BLOCKS = 3
SHORTEST_FOCUS_BLOCK = 45  # minutes


def press(cal, finding_id, who):
    facts = Facts(cal)
    finding = next((finding for finding in findings(facts) if finding["id"] == finding_id), None)
    if not finding or not finding.get("use"):
        raise Wrong("this is not in the numbers any more. Open the page again")
    return BUTTONS[finding["rule"]](facts, finding, who)


def find_time(cal, item_id, who):
    """A free hour for one task, from the list behind a card."""
    item = cal.item(item_id)
    end = cal.now().date() + timedelta(days=DAYS_AHEAD)
    found = _free_times(cal, [item["id"]], {"why": "This hour is free."}, end)
    return _offer(cal, who, f"An hour for {item['title']}", found)


def use_real_length(facts, finding, who):
    cal = facts.cal
    length = finding["use"]["length"]
    kind, _, id_ = finding["use"]["of"].partition(":")
    if kind == "habit":
        cal.put_habit({"id": id_, "minutes": length}, who)
        return _changed(cal, f"{facts.habits[id_]['name']}: {duration(length)} from now on")
    cal.set_settings({"lengths": {**facts.settings["lengths"], id_: length}}, who)
    return _changed(cal, f"A new task of {facts.lists[id_]['name']} has {duration(length)}")


def leave_a_gap(facts, finding, who):
    gap = finding["use"]["gap"]
    facts.cal.set_settings({"gap": gap}, who)
    return _changed(facts.cal, f"“Plan” leaves {duration(gap)} between two blocks")


def _changed(cal, said):
    return {"said": said, "change": cal.store.last_change()}


def keep_hours_free(facts, finding, who):
    """A block for the focus on the next days, where the best hours have room."""
    title = _focus_title(facts, finding["use"]["top"])
    room = Room(facts.cal, facts.today, _last_day(facts))
    lines = []
    for day in room.free:
        begin, end = _longest_free_span(room, day, *finding["use"]["hours"])
        if end - begin < SHORTEST_FOCUS_BLOCK:
            continue
        start, finish = (clock.wall(clock.at(clock.to_day(day), minute)) for minute in (begin, end))
        lines.append(
            {
                "do": "add",
                "item": {"title": title, "kind": "event", "start": start, "end": finish},
                "why": "In these hours you focus the most.",
            }
        )
    missed = [] if lines else [{"why": "These hours are full in the next days."}]
    found = {"lines": lines[:FOCUS_BLOCKS], "missed": missed}
    return _offer(facts.cal, who, "Hours for your focus", found, finding["id"])


def _focus_title(facts, owner):
    """The focus rounds stay when their task is gone for good."""
    if not owner:
        return "Focus"
    if owner.startswith("habit:"):
        return f"Focus: {facts.look_of(owner)['name']}"
    item = facts.item_of(owner)
    return f"Focus: {item['title']}" if item else "Focus"


def _longest_free_span(room, day, first_minute, last_minute):
    spans = [(max(begin, first_minute), min(end, last_minute)) for begin, end in room.spans(day)]
    return max(spans, key=lambda span: span[1] - span[0], default=(0, 0))


def move_habit(facts, finding, who):
    """The next days of a habit, in the part of the day or at the place where it works."""
    cal = facts.cal
    use = finding["use"]
    habit = facts.habits[use["habit"]]
    blocks = cal.habit_blocks(facts.today, _last_day(facts), [habit])
    movable = [block for block in blocks if _can_move(facts, block, use)]
    room = Room(cal, facts.today, _last_day(facts), {(block["owner"], block["key"]) for block in movable})

    wanted = [(block["key"], block["key"][:10], cal.length(block) or block["minutes"]) for block in movable]
    wanted += _days_to_add(facts, habit, {block["key"][:10] for block in blocks})
    lines = []
    for key, day, minutes in wanted:
        plan = cal.plan_on(habit, day) or habit["plans"][-1]
        places = [use["place"]] if use["place"] else plan["places"]
        time = room.fit(day, minutes, use["part"] or "any", places)
        if time:
            start, end = time
            room.take(start, end)
            owner = f"habit:{habit['id']}"
            lines.append({"do": "place", "owner": owner, "key": key, "start": start, "end": end, "why": use["why"]})

    missed = [] if lines else [{"why": "The next days have no free time for this, or it stands there already."}]
    button = finding["act"]["text"]
    title = f"{habit['name']}: {button[0].lower()}{button[1:]}"
    return _offer(cal, who, title, {"lines": lines, "missed": missed}, finding["id"])


def _can_move(facts, block, use):
    """Is this day of the habit still open, and not yet in the part of the day or at the place where the habit works?"""
    if block["state"] != "open":
        return False
    start = block["start"]
    if not start:
        return True
    is_over = start < clock.wall(facts.now)
    is_in_part = not use["part"] or part_of_day(start) == use["part"]
    is_at_place = not use["place"] or facts.place_of(block) == use["place"]
    return not is_over and not (is_in_part and is_at_place)


def _days_to_add(facts, habit, taken_days):
    """A habit "three times a week" has no days of its own. It gets the first days without it, as many as its goal
    needs."""
    end = _last_day(facts)
    wanted = []
    for need in facts.cal.to_place(facts.today, end):
        if need["habit"] != habit["id"] or need["key"]:
            continue
        week = clock.to_day(need["week"])
        days = clock.days(max(facts.today, week), min(end, week + timedelta(days=7)))
        free_days = [str(day) for day in days if str(day) not in taken_days]
        times = need["left"] if need["unit"] == "times" else math.ceil(need["left"] * 60 / need["minutes"])
        wanted += [("new", day, need["minutes"]) for day in free_days[: int(times)]]
    return wanted


def place_largest_task(facts, finding, who):
    tasks = sorted(_tasks_without_hour(facts.cal), key=lambda task: -(task["minutes"] or 0))
    return _offer_times(facts, finding, who, tasks[:1], {"part": finding["use"]["part"]})


def plan_weekday(facts, finding, who):
    tomorrow = facts.today + timedelta(days=1)
    day = next(day for day in clock.days(tomorrow, _last_day(facts)) if day.weekday() == finding["use"]["weekday"])
    return _offer_times(facts, finding, who, _main_tasks(facts.cal), {"day": str(day)})


def plan_day_at_place(facts, finding, who):
    tasks = _main_tasks(facts.cal)
    tomorrow = facts.today + timedelta(days=1)
    places = facts.cal.places(tomorrow, tomorrow + timedelta(days=DAYS_AHEAD_FOR_A_PLACE))
    there = [day for day in sorted(places) if facts.main_place_of(places[day]["parts"]) == finding["use"]["at"]]
    if tasks and not there:
        return {"proposal": None, "said": "No day at this place in the next three weeks."}
    return _offer_times(facts, finding, who, tasks, {"day": there[0]} if there else {})


def find_hours(facts, finding, who):
    tasks = [facts.items[id_] for id_ in finding["use"]["ids"]]
    return _offer_times(facts, finding, who, tasks, {})


def _tasks_without_hour(cal):
    return [
        task
        for task in cal.tasks({"kinds": ["task"]})
        if not task["parent_id"] and not task["rrule"] and (not task["start"] or task["all_day"] or task["late"])
    ]


def _main_tasks(cal):
    return sorted(_tasks_without_hour(cal), key=lambda task: (-task["priority"], -(task["minutes"] or 0)))[:2]


def _offer_times(facts, finding, who, tasks, wish):
    """Free times for these tasks. wish: the day or the part of the day that is wanted."""
    if not tasks:
        return {"proposal": None, "said": "There is no open task without an hour."}
    end = _last_day(facts)
    if "day" in wish:
        end = max(end, clock.to_day(wish["day"]) + timedelta(days=1))
    wish = {**wish, "why": finding["use"]["why"]}
    found = _free_times(facts.cal, [task["id"] for task in tasks], wish, end)
    return _offer(facts.cal, who, finding["act"]["text"], found, finding["id"])


def _last_day(facts):
    return facts.today + timedelta(days=DAYS_AHEAD)


def _free_times(cal, ids, wish, end):
    wishes = dict.fromkeys(ids, wish)
    return planner.plan(cal, str(cal.now().date()), str(end), habits=False, dated=False, ids=ids, wishes=wishes)


def _offer(cal, who, title, found, card=None):
    """A proposal in the calendar. found: {lines, missed}, as the planner gives it. card: the finding behind it."""
    missed = found["missed"]
    lines = [propose.check(cal, line) for line in found["lines"]]
    if not lines:
        said = missed[0]["why"] if missed else "Its time is free already. It can stay there."
        return {"proposal": None, "said": said}
    scope = {"missed": missed, "card": card} if card else {"missed": missed}
    return {"proposal": propose.store_plan(cal, title, lines, who, **scope)}


BUTTONS = {
    "real": use_real_length,
    "late": leave_a_gap,
    "hours": keep_hours_free,
    "habit": move_habit,
    "long": place_largest_task,
    "weekday": plan_weekday,
    "place": plan_day_at_place,
    "wait": find_hours,
    "pushed": find_hours,
    "oldest": find_hours,
}

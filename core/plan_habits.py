"""The habits in a plan (planner.py).

One that overlaps moves. One without an hour gets it on its day, or on the best days of its week."""

from datetime import timedelta
from math import ceil

from . import clock
from .days import apart
from .room import CROWDED_FRAME, FRAME, at_the_same_time, name_of

ALMOST_NOTHING = 0.01  # the hours of a week are rounded, so a very small rest is no block


def overlapping(blocks, now):
    """The habits, not over yet, at the same time as a task or an event."""
    timed = [block for block in blocks if block["state"] == "open" and not block["all_day"]]
    others = [block for block in timed if block["kind"] != "habit"]
    habits = [block for block in timed if block["kind"] == "habit" and block["start"] >= now]
    return [habit for habit in habits if any(_overlap(habit, other) for other in others)]


def _overlap(one, other):
    return at_the_same_time(one, other) and not apart(one, other)


def move_overlapping(draft, habits):
    for habit in sorted(habits, key=lambda block: block["start"]):
        day = habit["start"][:10]
        minutes = draft.cal.length(habit)
        line = {
            "owner": habit["owner"],
            "key": habit["key"],
            "title": habit["title"],
            "color": habit["color"],
            "minutes": minutes,
        }
        near = clock.minutes_of(habit["start"][11:])
        time = draft.room.fit(day, minutes, habit["part"], habit["places"], near=near)
        if time:
            why = "It overlapped with something else. This is the nearest free time on this day."
            draft.place(line, time, why, habit)
            continue
        draft.room.take(habit["start"], habit["end"], habit)
        wanted = draft.room.in_words(minutes, habit["part"], habit["places"])
        draft.miss(line, f"It overlaps with something else on {name_of(day)}, and that day has no other free {wanted}.")


def place_habits(draft):
    wanted = draft.cal.to_place(draft.start, draft.end)
    frames = [habit for habit in wanted if habit["frame"]]
    others = [habit for habit in wanted if not habit["frame"]]
    for habits in (frames, others):
        _place_on_their_days(draft, [habit for habit in habits if habit["key"]])
        for habit in habits:
            if not habit["key"]:
                _place_in_its_week(draft, habit)


def _place_on_their_days(draft, habits):
    by_day = {}
    for habit in habits:
        by_day.setdefault(habit["day"], []).append(habit)
    for day in sorted(by_day):
        times = _times_on_day(draft.room, day, by_day[day])
        for habit in by_day[day]:
            time = times[habit["habit"], habit["key"]]
            wanted = draft.room.in_words(habit["minutes"], habit["part"], habit["places"])
            if time:
                draft.place(_line(habit), time, f"The first free {wanted} on this day.", _as_block(habit))
            else:
                draft.miss(_line(habit), f"No free {wanted} on {name_of(day)}.")


def _times_on_day(room, day, habits):
    """{(habit, key): its time or None}. The order of the list decides, unless more habits fit when the one with the
    least room is the first."""

    def minutes_to_spare(habit):
        spans = room.spans(day, habit["part"], habit["places"])
        return sum(max(0, end - begin - habit["minutes"]) for begin, end in spans)

    in_order_of_list = _try_in_order(room, day, habits)
    least_room_first = _try_in_order(room, day, sorted(habits, key=minutes_to_spare))
    return min(in_order_of_list, least_room_first, key=lambda times: list(times.values()).count(None))


def _try_in_order(room, day, habits):
    """The times that the habits get in this order. The day is as free after it as before."""
    busy = list(room.busy[day])
    times = {}
    for habit in habits:
        time = _first_time(room, day, habit)
        if time:
            room.take(*time, _as_block(habit))
        times[habit["habit"], habit["key"]] = time
    room.busy[day] = busy
    return times


def _first_time(room, day, habit):
    """A frame looks for a time without tasks and other habits. When there is none, they stand in it."""
    wanted = (day, habit["minutes"], habit["part"], habit["places"])
    if habit["frame"]:
        return room.fit(*wanted, seek=[FRAME]) or room.fit(*wanted, seek=[CROWDED_FRAME])
    return room.fit(*wanted)


def _place_in_its_week(draft, habit):
    """A habit "three times a week" gets a block on different days. One with hours a week can use a day two times."""
    line = {**_line(habit), "key": "new"}
    week_start = clock.to_day(habit["week"])
    week_end = week_start + timedelta(days=7)
    week = [str(day) for day in clock.days(max(week_start, draft.start), min(week_end, draft.end))]
    used_days = _days_of_habit(draft.cal, line["owner"], week_start - timedelta(days=1), week_end + timedelta(days=1))
    counts_hours = habit["unit"] == "hours"
    blocks_left = habit["left"] * 60 / habit["minutes"] if counts_hours else habit["left"]
    while blocks_left > ALMOST_NOTHING:
        time = _time_on_best_day(draft.room, habit, [day for day in week if day not in used_days], used_days)
        if not time and counts_hours:
            time = _time_on_best_day(draft.room, habit, week, used_days)
        if not time:
            break
        used_days.add(time[0][:10])
        blocks_left -= 1
        draft.place(line, time, "A day of this week with much free time.", _as_block(habit))
    if blocks_left > ALMOST_NOTHING:
        wanted = draft.room.in_words(habit["minutes"], habit["part"], habit["places"])
        title = f"{habit['title']} ({ceil(blocks_left)} more)"
        draft.miss({**line, "title": title}, f"No other day of this week has a free {wanted}.")


def _days_of_habit(cal, owner, start, end):
    blocks = cal.habit_blocks(start, end)
    return {(block["start"] or block["key"])[:10] for block in blocks if block["owner"] == owner}


def _time_on_best_day(room, habit, days, used_days):
    """A time on the day with the most free time. A day next to a used one comes after all others."""
    seek = [FRAME] if habit["frame"] else []

    def is_next_to_used_day(day):
        date = clock.to_day(day)
        return str(date - timedelta(days=1)) in used_days or str(date + timedelta(days=1)) in used_days

    def rank(day):
        return is_next_to_used_day(day), -room.amount(day, habit["part"], habit["places"], seek), day

    for day in sorted(days, key=rank):
        time = _first_time(room, day, habit)
        if time:
            return time
    return None


def _line(habit):
    return {
        "owner": f"habit:{habit['habit']}",
        "key": habit["key"],
        "title": habit["title"],
        "color": habit["color"],
        "minutes": habit["minutes"],
    }


def _as_block(habit):
    return {"kind": "habit", "frame": habit["frame"], "inside": habit["inside"], "title": habit["title"]}

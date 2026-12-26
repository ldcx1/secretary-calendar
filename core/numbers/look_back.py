"""The look back at one week in five short cards: what was done, where the time went, the longest quiet time, what
went on, and one question."""

from collections import Counter
from datetime import timedelta

from .. import clock
from ..clock import Wrong
from .facts import day_of, merge_rounds
from .this_week import usual_range

LOOK_BACK = "look-back"  # the tag of an answer to the question "what do you want to do in another way?"
MOST_THAT_WENT_ON = 20


def look_back(facts, day=None):
    """The week of `day`, else the last one that is over."""
    week = facts.week - timedelta(days=7)
    if day:
        week = clock.monday(clock.to_day(day), facts.settings["first_day"])
    if not facts.weeks[0] <= week <= facts.week:
        raise Wrong("the look back knows the last 12 weeks")

    days = [str(date) for date in clock.days(week, week + timedelta(days=7))]
    done = _done_in(facts, week)
    weeks_before = [
        before
        for before in facts.weeks
        if before < week and facts.first_day and str(before + timedelta(days=6)) >= facts.first_day
    ]
    return {
        "week": str(week),
        "tasks": sum(thing["kind"] == "task" for thing in done),
        "habits": sum(thing["kind"] == "habit" for thing in done),
        "days": [_one_day(facts, date, done) for date in days],
        "places": _places_of(facts, days),
        **usual_range([len(_done_in(facts, before)) for before in weeks_before]),
        "time": _time_by_group(facts, week),
        "best": _longest_round(facts, days),
        "went_on": _went_on(facts, days),
        "wrote": _last_answer(facts, days),
        "older": str(week - timedelta(days=7)) if week > facts.weeks[0] else None,
        "newer": str(week + timedelta(days=7)) if week < facts.week else None,
    }


def _one_day(facts, day, done):
    place = facts.place_rows.get(facts.main_place(day)) or {}
    return {"day": day, "done": sum(thing["at"][:10] == day for thing in done), "place": place.get("color")}


def _done_in(facts, week):
    begin, end = str(week), str(week + timedelta(days=7))
    return [thing for thing in facts.done if begin <= thing["at"][:10] < end]


def _places_of(facts, days):
    places = dict.fromkeys(facts.main_place(day) for day in days)
    return [facts.look_of(f"place:{place}") for place in places if place in facts.place_rows]


def _time_by_group(facts, week):
    minutes_of = Counter()
    for time in facts.spans()["real"]:
        if time.week == week:
            minutes_of[time.thing["group"]] += time.minutes
    return [{"of": group, **facts.look_of(group), "minutes": minutes} for group, minutes in minutes_of.most_common()]


def _longest_round(facts, days):
    rounds = merge_rounds(stretch for stretch in facts.focus if stretch["start"][:10] in days)
    if not rounds:
        return None
    longest = max(rounds, key=lambda round_: round_["minutes"])
    return {**facts.focus_row(longest, longest["minutes"]), "minutes": longest["minutes"]}


def _went_on(facts, days):
    """What moved from this week to a later one, and what is still open on a day of this week that is over."""
    last_day = days[-1]
    rows = {}
    for move in facts.moves:
        item = facts.item_of(move["owner"])
        if move["when"] not in days or move["to"] <= last_day or not item or item["deleted_at"]:
            continue
        rows[move["owner"]] = facts.row(
            move["owner"],
            item["title"],
            item["start"] or move["to"],
            "done" if item["state"] == "done" else "",
            state=item["state"],
        )
    for block in facts.blocks:
        is_open_task = block["kind"] == "task" and block["state"] == "open" and not block["repeat"]
        if is_open_task and day_of(block) in days and day_of(block) < str(facts.today):
            row = facts.row(block["owner"], block["title"], block["start"], "still open", state="open")
            rows.setdefault(block["owner"], row)
    return list(rows.values())[:MOST_THAT_WENT_ON]


def _last_answer(facts, days):
    """What you wrote in the look back of this week, or before it."""
    notes = facts.cal.store.all(
        "item", "deleted_at IS NULL AND tags LIKE ?", (f'%"{LOOK_BACK}"%',), order="created_at DESC"
    )
    for note in notes:
        day = str(facts.day_of_stamp(note["created_at"]))
        if day <= days[-1]:
            return {"text": note["title"], "day": day, "done": note["state"] == "done"}
    return None

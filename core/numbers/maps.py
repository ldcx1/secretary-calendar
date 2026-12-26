"""The three maps of "Look closer": the time of each week, a year of days, and the hours of the week."""

from collections import defaultdict

from .. import clock
from .minutes import by_hour, by_place, has_hour

# The place of each measure in a cell of the two maps of what was done.
SIDE = {"focus": 0, "task": 1, "habit": 2}


def time_of_weeks(facts):
    """The minutes of each week by list, habit and place: {group: [[planned, real] for each week]}."""
    sums = defaultdict(lambda: [[0, 0] for _ in facts.weeks])
    number_of = {week: number for number, week in enumerate(facts.weeks)}
    for side, measure in enumerate(("planned", "real")):
        for time in facts.spans()[measure]:
            if time.week not in number_of:
                continue
            number = number_of[time.week]
            sums[time.thing["group"]][number][side] += time.minutes
            for place, minutes in by_place(facts, time):
                sums[f"place:{place or 'none'}"][number][side] += minutes
    return {"weeks": [str(week) for week in facts.weeks], "sums": dict(sums)}


def done_by_day(facts):
    """[[day, group, focus, tasks, habits], ...] of the last year."""
    cells = defaultdict(lambda: [0, 0, 0])
    for piece in facts.focus_pieces:
        stretch = piece.thing
        cells[stretch["start"][:10], stretch["group"]][SIDE["focus"]] += piece.end - piece.start
    for thing in facts.done:
        cells[thing["at"][:10], thing["group"]][SIDE[thing["kind"]]] += 1
    return [[*key, *amounts] for key, amounts in sorted(cells.items())]


def done_by_hour(facts):
    """[[weekday, hour, group, focus, tasks, habits], ...] of the last 12 weeks."""
    first_day = str(facts.weeks[0])
    cells = defaultdict(lambda: [0, 0, 0])
    for piece in facts.focus_pieces:
        if piece.thing["start"][:10] < first_day:
            continue
        for day, hour, minutes in by_hour(piece):
            cells[day.weekday(), hour, piece.thing["group"]][SIDE["focus"]] += minutes
    for thing in facts.done:
        at = thing["at"]
        if at[:10] >= first_day and has_hour(at):
            cells[clock.to_day(at[:10]).weekday(), int(at[11:13]), thing["group"]][SIDE[thing["kind"]]] += 1
    return [[*key, *amounts] for key, amounts in sorted(cells.items())]

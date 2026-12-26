"""What the tests of the planner, the frames and the subtasks share."""

from core import numbers, planner

DAY = "2026-12-24"  # a Thursday, one day after "now" (base.py)
NEXT_DAY = "2026-12-25"


def planned(cal, start, end, **more):
    """[(title, start, end), ...] of the lines, and the titles of what did not fit."""
    found = planner.plan(cal, start, end, **more)
    lines = [(line["title"], line["start"][5:], line["end"][11:]) for line in found["lines"]]
    return lines, [missed["title"] for missed in found["missed"]]


def counted_minutes(cal, kind="real"):
    """What the page "Numbers" counts on DAY: {title: minutes}."""
    minutes_of = {}
    for _, day, _, minutes, thing in numbers.Facts(cal).spans()[kind]:
        if str(day) == DAY:
            minutes_of[thing["title"]] = minutes_of.get(thing["title"], 0) + minutes
    return minutes_of

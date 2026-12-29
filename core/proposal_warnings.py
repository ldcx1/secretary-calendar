"""What is not good about the times in a proposal, in words: an overlap, a time outside your hours, a wrong place."""

from datetime import timedelta

from . import clock, proposal_places
from .days import apart
from .proposal_lines import plan_of
from .room import at_the_same_time

LONGEST_RANGE = timedelta(days=400)


def warn(cal, lines):
    """Write the warnings into the lines that have an hour, and into the ones that say where you will be."""
    for line in lines:
        if line["do"] == "stay":
            line["warn"] = proposal_places.warning(cal, line)
    placed = [line for line in lines if line.get("start") and len(line["start"]) > 10]
    if not placed:
        return lines
    start = clock.to_day(min(line["start"] for line in placed)[:10])
    end = clock.to_day(max(line["end"] for line in placed)[:10]) + timedelta(days=1)
    calendar = cal.range(start, min(end, start + LONGEST_RANGE))
    settings = cal.settings()
    now = clock.wall(cal.now())
    for line in placed:
        line.update(_frame_or_parent(cal, line))
    around = _blocks_that_stay(calendar["blocks"], placed) + placed
    for line in placed:
        beside = [block for block in around if block is not line and at_the_same_time(block, line)]
        warnings = [
            line["warn"],
            "This hour is over." if line["end"] <= now else "",
            _overlap(line, beside),
            _outside_your_hours(line, beside, settings),
            _wrong_place(cal, line, calendar["places"]),
        ]
        line["warn"] = " ".join(warning for warning in warnings if warning)
    return lines


def _blocks_that_stay(blocks, placed):
    moving = {(line.get("owner"), line.get("key")) for line in placed}
    timed = [block for block in blocks if block["state"] == "open" and not block["all_day"]]
    return [block for block in timed if (block["owner"], block["key"]) not in moving]


def _overlap(line, beside):
    titles = [block["title"] for block in beside if not apart(block, line)]
    if not titles:
        return ""
    more = f" and {len(titles) - 1} more" if len(titles) > 1 else ""
    return f"Overlaps with {titles[0]}{more}."


def _outside_your_hours(line, beside, settings):
    # The time of a frame is one that you gave yourself, so everything in it is right.
    if any(_is_in_frame(line, block) for block in beside):
        return ""
    day_end = "24:00" if settings["day_end"] == "00:00" else settings["day_end"]
    begin_hour, end_hour = line["start"][11:], line["end"][11:]
    ends_on_next_day = line["end"][:10] > line["start"][:10]
    is_too_early = begin_hour < settings["day_start"]
    is_too_late = end_hour != "00:00" and (end_hour > day_end or ends_on_next_day)
    return "Outside your hours." if is_too_early or is_too_late else ""


def _is_in_frame(line, block):
    return block.get("frame") and block["start"] <= line["start"] and line["end"] <= block["end"]


def _wrong_place(cal, line, places):
    wanted = _places_of(cal, line)
    if not wanted or cal.at_place(places, line["start"], line["end"], wanted):
        return ""
    return "You are at another place then."


def _stored(cal, line):
    """The kind and the row of the task or habit of this line. A line that adds something has none."""
    kind, _, key = (line.get("owner") or "").partition(":")
    return kind, cal.store.get(kind, key) if kind in ("item", "habit") else None


def _places_of(cal, line):
    kind, row = _stored(cal, line)
    if not row:
        return []
    if kind == "habit":
        return plan_of(cal, row, line["start"][:10])["places"]
    return [row["place_id"]] if row["place_id"] else []


def _frame_or_parent(cal, line):
    """Is this line a frame, or a subtask? The page and `days.apart` need it."""
    kind, row = _stored(cal, line)
    if kind == "habit":
        return {"frame": bool(row and plan_of(cal, row, line["start"][:10]).get("frame"))}
    item = row or line.get("item")
    if not item:
        return {"frame": False}
    parent = item.get("parent_id") and cal.store.get("item", item["parent_id"])
    return {"parent_id": parent["id"], "parent": parent["title"]} if parent else {}

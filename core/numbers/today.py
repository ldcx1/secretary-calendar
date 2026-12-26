"""Today from morning to night on the page "Numbers": the plan, and what happened."""

from .. import clock
from .facts import day_of
from .minutes import is_by_agent


def one_day(facts):
    today = str(facts.today)
    blocks = [block for block in facts.blocks if _stands_on(block, today)]
    to_do = [block for block in blocks if block["kind"] != "event" and block["state"] in ("open", "done")]
    planned = {(block["owner"], block["key"]) for block in to_do}
    unplanned = [
        thing for thing in facts.done if thing["at"][:10] == today and (thing["owner"], thing["key"]) not in planned
    ]
    doing, coming = _now_and_next(facts, blocks)
    return {
        "day": today,
        "done": sum(block["state"] == "done" for block in to_do) + len(unplanned),
        "all": len(to_do) + len(unplanned),
        "focus": sum(piece.end - piece.start for piece in facts.focus_pieces if _begins_on(piece.thing, today)),
        "next": _short(coming) if coming else None,
        "doing": _short(doing) if doing else None,
        "blocks": [_short(block) for block in sorted(blocks, key=_blocks_without_hour_last)],
        "more": [_with_color(facts, thing, ("owner", "key", "title", "at")) for thing in unplanned],
        "focused": [
            _with_color(facts, stretch, ("start", "end", "title", "owner"))
            for stretch in facts.focus
            if _begins_on(stretch, today)
        ],
        "places": facts.place_parts(today),
        "from": facts.day_start,
        "to": facts.day_end,
    }


def _begins_on(stretch, day):
    return stretch["start"][:10] == day


def _with_color(facts, thing, fields):
    return {**{field: thing[field] for field in fields}, "color": facts.color_of(thing["owner"])}


def _stands_on(block, day):
    if day_of(block) == day:
        return True
    if not block["start"] or block["start"][:10] > day:
        return False
    end_day, _, end_hour = block["end"].partition("T")
    if end_day > day:
        return True
    return end_day == day and not block["all_day"] and end_hour > "00:00"


def _now_and_next(facts, blocks):
    """What you do at this moment, and what comes next. A subtask comes before its task, and a frame is no thing to
    do."""
    now = clock.wall(facts.now)
    yours = [
        block
        for block in blocks
        if block["state"] == "open"
        and block["start"]
        and not block["all_day"]
        and not block.get("frame")
        and not is_by_agent(block.get("work"))
    ]
    yours.sort(key=lambda block: (block["start"], bool(block.get("parent_id"))))
    doing = [block for block in yours if block["start"] <= now < block["end"]]
    coming = [block for block in yours if block["start"] > now]
    return doing[-1] if doing else None, coming[0] if coming else None


def _blocks_without_hour_last(block):
    return block["start"] or "~"


def _short(block):
    fields = ("owner", "key", "title", "start", "end", "state", "color", "kind", "all_day")
    return {**{field: block[field] for field in fields}, "frame": bool(block.get("frame"))}

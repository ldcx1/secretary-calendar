"""All that stands on the days, for the page: blocks, places, focus, and what still needs a time."""

from datetime import date
from heapq import heappop, heappush

from . import clock, limits
from .clock import Wrong

MOST_DAYS = 400
MOST_COMING = 12


def _stands_in_its_task(subtask, task):
    is_below = subtask.get("parent_id") and task.get("owner") == f"item:{subtask['parent_id']}"
    return bool(is_below and task["start"] <= subtask["start"] and subtask["end"] <= task["end"])


def apart(a, b):
    """Two blocks at the same time that do not overlap: a frame with what stands in it, and a task with its subtask
    inside it."""
    one_is_a_frame = bool(a.get("frame")) != bool(b.get("frame"))
    return one_is_a_frame or _stands_in_its_task(a, b) or _stands_in_its_task(b, a)


def _mark_overlaps(blocks):
    """Go through the day once, with the blocks that still run. A block that overlaps is marked already, so the next one
    looks only for the first of these: thousands of entries at one hour are marked in the time of a view."""
    for block in blocks:
        block["conflict"] = False
    open_ones = [block for block in blocks if not block["all_day"] and block["state"] == "open"]
    open_ones.sort(key=lambda block: block["start"])
    unmarked = []
    marked = []  # a heap: (end, number, block), so the first one that ends is the first one to go
    for number, block in enumerate(open_ones):
        while marked and marked[0][0] <= block["start"]:
            heappop(marked)
        unmarked = [other for other in unmarked if other[0] > block["start"]]
        touched = [other for other in unmarked if not apart(other[2], block)]
        for other in touched:
            other[2]["conflict"] = True
            heappush(marked, other)
        unmarked = [other for other in unmarked if not other[2]["conflict"]]
        block["conflict"] = bool(touched) or any(not apart(other, block) for _, _, other in marked)
        if block["conflict"]:
            heappush(marked, (block["end"], number, block))
        else:
            unmarked.append((block["end"], number, block))


def _wanted_places(block):
    """A habit can have more than one place, an item has one."""
    if block.get("places"):
        return block["places"]
    return [block["place_id"]] if block.get("place_id") else []


def _to_day(value):
    return value if isinstance(value, date) else clock.to_day(value)


class DaysPart:
    def range(self, start, end):
        """All that the page shows from start to the day before end."""
        start = _to_day(start)
        end = _to_day(end)
        if not 0 < (end - start).days <= MOST_DAYS:
            raise Wrong("ask for 1 to 400 days. The last day itself is not in it")
        habits = self.habit_blocks(start, end)
        items = self.item_blocks(start, end)
        blocks = items + [block for block in habits if block["start"]]
        places = self.places(start, end)
        _mark_overlaps(blocks)
        for block in blocks:
            block["wrong_place"] = self._is_at_wrong_place(block, places)
        now = clock.wall(self.now())
        today = now[:10]
        coming = [card for card in self.specials() if card["start"] >= today or card["pinned"]]
        return {
            "start": str(start),
            "end": str(end),
            "now": now,
            "zone": self.zone,
            "blocks": blocks,
            "is_cut": len(items) == limits.MOST_IN_A_VIEW,
            "places": places,
            "stays": self.stays_in_view(start, end),
            "focus": self.focus_blocks(start, end),
            "to_place": self.to_place(start, end, habits),
            "coming": coming[:MOST_COMING],
        }

    def _is_at_wrong_place(self, block, places):
        wanted = _wanted_places(block)
        if not wanted or block["all_day"] or block["state"] != "open":
            return False
        return not self.at_place(places, block["start"], block["end"], wanted)

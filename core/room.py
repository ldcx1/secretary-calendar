"""The free time of some days: where it is, what fits into it, and how to say it in words.

A time inside a day is a number of minutes: 540 is 09:00, and 1440 is the end of the day."""

from datetime import timedelta
from itertools import pairwise, product
from typing import NamedTuple

from . import clock
from .clock import MINUTES_OF_A_DAY
from .fields import PARTS

STEP = 15

# The names of those who look for time. Each block knows for which names it is not in the way (`_opens_for`).
FRAME = "a frame with only events in it"
CROWDED_FRAME = "a frame with tasks and habits in it"
IN_ANY_FRAME = "something inside a frame"


class Busy(NamedTuple):
    """The part of a block that is on one day."""

    begin: int
    end: int
    kind: str
    opens_for: set
    title: str


class Room:
    """The free time from start to the day before end. The blocks in `without`, as (owner, key), count as free."""

    def __init__(self, cal, start, end, without=()):
        settings = cal.settings()
        now = cal.now()
        days = [str(day) for day in clock.days(start, end)]
        self.gap = settings["gap"]
        self.places = cal.places(start, end)
        self.names = {place["id"]: place["name"] for place in cal.store.all("place")}
        self.not_before = {day: _first_minute_left(day, now) for day in days}
        self.free = {day: _hours_left(self.not_before[day], settings) for day in days}
        self.busy = {day: [] for day in days}
        for block in cal.item_blocks(start, end) + cal.habit_blocks(start, end):
            if _takes_time(block) and (block["owner"], block["key"]) not in without:
                self.take(block["start"], block["end"], block)
        for focus in cal.focus_blocks(start, end):
            self.take(focus["start"], focus["end"], {"kind": "focus"})

    def take(self, start, end, block=None):
        """This time is not free any more."""
        block = block or {}
        kind = "frame" if block.get("frame") else block.get("kind")
        first_day = clock.to_day(start[:10])
        last_day = clock.to_day(end[:10])
        for day in map(str, clock.days(first_day, last_day + timedelta(days=1))):
            if day in self.busy:
                part = Busy(minute_on(day, start), minute_on(day, end), kind, _opens_for(block), block.get("title"))
                self.busy[day].append(part)

    def inside(self, day, names):
        """The blocks of a day that have free time for one of these names: [(begin, end), ...]."""
        seekers = set(names)
        return sorted((block.begin, block.end) for block in self.busy.get(day, ()) if block.opens_for & seekers)

    def lists_with_a_frame(self):
        """The names of the lists whose tasks can stand in a frame."""
        frames = [block for blocks in self.busy.values() for block in blocks if block.kind == "frame"]
        return set().union(*(frame.opens_for for frame in frames))

    def title_around(self, moment, name):
        """The title of the block that stands around this moment and is open for this name."""
        day = moment[:10]
        minute = minute_on(day, moment)
        around = (block for block in self.busy[day] if block.begin <= minute < block.end)
        return next(block.title for block in around if name in block.opens_for)

    def spans(self, day, part="any", places=(), seek=(), windows=None):
        """The free spans of a day: [(540, 660), ...]. `seek`: the names of the one who looks for time.
        `windows`: look only in these spans, also when they are outside your hours."""
        not_before = self.not_before.get(day)
        if not_before is None:
            return []
        if windows is None:
            if not self.free[day]:
                return []
            windows = [self.free[day]]
        limits = self._spans_at(day, places, part) if places else [PARTS[part]]
        seekers = set(seek)
        in_the_way = sorted((block.begin, block.end) for block in self.busy[day] if not block.opens_for & seekers)
        spans = []
        for window, limit in product(windows, limits):
            begin = max(window[0], limit[0], not_before)
            end = min(window[1], limit[1])
            spans += self._gaps(begin, end, in_the_way)
        return spans

    def _spans_at(self, day, places, part):
        """The spans of this part of the day at one of these places."""
        part_begin, part_end = PARTS[part]
        stays = (self.places.get(day) or {}).get("parts") or []
        spans = []
        for (begin, place), (end, _) in pairwise([*stays, ("24:00", None)]):
            if place not in places:
                continue
            begin = max(clock.minutes_of(begin), part_begin)
            end = min(clock.minutes_of(end), part_end)
            stays_there = spans and spans[-1][1] == begin
            if stays_there:
                begin = spans.pop()[0]
            spans.append((begin, end))
        return spans

    def _gaps(self, begin, end, blocks):
        """What the sorted blocks leave free between begin and end, with the break around each of them."""
        gaps = []
        for block_begin, block_end in blocks:
            if block_end + self.gap <= begin or block_begin - self.gap >= end:
                continue
            if block_begin - self.gap > begin:
                gaps.append((begin, block_begin - self.gap))
            begin = max(begin, block_end + self.gap)
        if begin < end:
            gaps.append((begin, end))
        return gaps

    def fit(self, day, minutes, part="any", places=(), near=None, after=None, **more):
        """The first free time that is long enough, or the nearest one to the minute `near`: (start, end) or None.
        It is not before the moment `after`. `more` goes to `spans`."""
        earliest = minute_on(day, after) if after else 0
        starts = []
        for begin, end in self.spans(day, part, places, **more):
            first_start = _round_up(max(begin, earliest))
            last_start = _round_down(end - minutes)
            if first_start <= last_start:
                starts.append((first_start, last_start))
        if not starts:
            return None
        if near is None:
            start = starts[0][0]
        else:
            nearest = [min(max(first_start, near), last_start) for first_start, last_start in starts]
            start = min(nearest, key=lambda minute: abs(minute - near))
        return _moment(day, start), _moment(day, start + minutes)

    def amount(self, day, part="any", places=(), seek=()):
        """The free minutes of a day."""
        return sum(end - begin for begin, end in self.spans(day, part, places, seek))

    def in_words(self, minutes, part, places):
        """What somebody looks for: "1 h 30 min in the morning at Home"."""
        hours, rest = divmod(minutes, 60)
        words = []
        if hours:
            words.append(f"{hours} h")
        if rest:
            words.append(f"{rest} min")
        if part != "any":
            words.append(f"in the {part}")
        if places:
            words.append("at " + " or ".join(self.names.get(place, "?") for place in places))
        return " ".join(words)


def _first_minute_left(day, now):
    """The first minute of the day that is not over, or None when the whole day is over."""
    today = str(now.date())
    if day < today:
        return None
    return _round_up(now.hour * 60 + now.minute) if day == today else 0


def _hours_left(not_before, settings):
    """What is left of your hours on a day: (begin, end) or None."""
    if not_before is None:
        return None
    begin = max(clock.minutes_of(settings["day_start"]), not_before)
    end = clock.minutes_of(settings["day_end"]) or MINUTES_OF_A_DAY
    return (begin, end) if begin < end else None


def _takes_time(block):
    return block["start"] and not block["all_day"] and block["state"] not in ("wont", "skipped")


def _opens_for(block):
    """The names of those who can stand inside this block, or over it.

    A list has the name "list:<id>", and a task "item:<id>" for its subtasks."""
    if block.get("frame"):
        return {IN_ANY_FRAME, *(f"list:{key}" for key in block.get("inside") or [])}
    if block.get("kind") == "event":
        return {FRAME, CROWDED_FRAME}
    if block.get("kind") == "task" and block.get("owner"):
        return {CROWDED_FRAME, block["owner"]}
    return {CROWDED_FRAME}


def at_the_same_time(one, other):
    return one["start"] < other["end"] and other["start"] < one["end"]


def minute_on(day, moment):
    """The minute of the day at this moment. It is 0 before the day and 1440 after it."""
    midnight = clock.at(clock.to_day(day), 0)
    minutes = int((clock.to_wall(moment) - midnight).total_seconds() // 60)
    return min(max(minutes, 0), MINUTES_OF_A_DAY)


def _moment(day, minute):
    return clock.wall(clock.at(clock.to_day(day), minute))


def _round_up(minute):
    return -(-minute // STEP) * STEP


def _round_down(minute):
    return minute // STEP * STEP


def name_of(day):
    """ "Thursday 24 December"."""
    date = clock.to_day(day)
    return f"{date:%A} {date.day} {date:%B}"


def free_hours(cal, start, end, minutes=30, room=None):
    """The free hours of each day from start to the day before end, for a person or an agent."""
    room = room or Room(cal, start, end)
    return {day: _hours(day, room.spans(day), minutes) for day in room.free}


def _hours(day, spans, minutes):
    """The spans of this length or longer: [["09:00", "11:00"], ...]."""
    return [[_hour(day, begin), _hour(day, end)] for begin, end in spans if end - begin >= minutes]


def _hour(day, minute):
    return "24:00" if minute == MINUTES_OF_A_DAY else _moment(day, minute)[11:]


def describe_frame(cal, room, frame, blocks):
    """What an agent knows about a frame: that it is one, what stands in it, and what is free in it."""
    days = [day for day in room.busy if frame["start"][:10] <= day <= frame["end"][:10]]
    free_in_it = []
    for day in days:
        window = (minute_on(day, frame["start"]), minute_on(day, frame["end"]))
        for hours in _hours(day, room.spans(day, seek=[IN_ANY_FRAME], windows=[window]), STEP):
            span = "-".join(hours)
            free_in_it.append(span if len(days) == 1 else f"{day} {span}")
    in_it = [
        block["title"]
        for block in blocks
        if not block["all_day"] and not block.get("frame") and at_the_same_time(block, frame)
    ]
    lists = {row["id"]: row["name"] for row in cal.store.all("list")}
    return {
        "frame": "other things may stand in it",
        "in_it": in_it,
        "free_in_it": free_in_it,
        "for_the_lists": [lists[key] for key in frame["inside"] if key in lists],
    }

"""The planner. It finds times with fixed rules and no model, and it only proposes.

1. What has a time stays where it is. Only a habit that overlaps with a task or an event moves, to the nearest free
   time of the same day.
2. Habits come first, in the order of your list, then tasks. The earlier day and the higher priority win. When a habit
   does not fit in this order, the habits of that day come again, and the one with the least room is the first.
3. Each one gets the first free time that is long enough: inside your hours, in its part of the day, at its place,
   and not in the past. A habit "three times a week" gets the days with the most free time, with a day between them
   when there is one.
4. A habit that is a frame comes before all other habits. An event never stands in its way: it stands in the frame.
   The tasks of its lists go into the free parts of the frame first, then into other free time. Nothing else goes
   inside. With `fill`, tasks of these lists without a day come too, and only into the frame.
5. When the subtasks of a task have a length, they get the times, in their order, and the task itself gets none.
6. What does not fit is listed, with the reason. Nothing is made shorter.

The rules for habits are in plan_habits.py, for tasks in plan_tasks.py, and the free time is in room.py."""

from datetime import timedelta

from . import clock
from .clock import Wrong
from .plan_habits import move_overlapping, overlapping, place_habits
from .plan_tasks import TaskPlanner
from .room import Room
from .subtasks import SubtasksWithLength, has_hour

LONGEST_PLAN = timedelta(days=62)


class Draft:
    """The plan while it grows. Each time that it gives away is taken in the room."""

    def __init__(self, cal, start, end, room):
        self.cal = cal
        self.start = start
        self.end = end
        self.room = room
        self.lines = []
        self.missed = []

    def place(self, line, time, why, block):
        start, end = time
        self.room.take(start, end, block)
        self.lines.append({"do": "place", **line, "start": start, "end": end, "why": why})

    def miss(self, line, why):
        self.missed.append({"title": line["title"], "owner": line["owner"], "minutes": line["minutes"], "why": why})


def plan(cal, start, end, habits=True, dated=True, ids=(), order=(), wishes=None, fill=False):
    """Find times from start to the day before end: {"lines": [...], "missed": [...]}, each line for `propose.check`.

    `dated`: tasks with a day but no hour. `ids`: more tasks, also without a day. `order`: ids in the order to use.
    `wishes`: {id: {"day": ..., "part": ..., "minutes": ..., "why": ...}}, for example from a model.
    `fill`: fill the frames with the tasks of their lists that have no day."""
    start = max(clock.to_day(start), cal.now().date())
    end = clock.to_day(end)
    if end <= start:
        raise Wrong("these days are over")
    if end - start > LONGEST_PLAN:
        raise Wrong("plan two months at most")
    ids = set(ids)
    subtasks = SubtasksWithLength(cal)
    blocks = cal.range(start, end)["blocks"]
    habits_to_move = overlapping(blocks, clock.wall(cal.now())) if habits else []
    tasks_to_move = [block for block in blocks if _is_chosen_block(block, ids, subtasks)]
    moving = {(block["owner"], block["key"]) for block in habits_to_move + tasks_to_move}
    draft = Draft(cal, start, end, Room(cal, start, end, without=moving))
    if habits:
        move_overlapping(draft, habits_to_move)
        place_habits(draft)
    TaskPlanner(draft, subtasks, ids, wishes or {}).place(dated, fill, order or ())
    return {"lines": draft.lines, "missed": draft.missed}


def _is_chosen_block(block, ids, subtasks):
    """A chosen task with an hour can get another one. When its subtasks get the times, it stays."""
    key = block["owner"].removeprefix("item:")
    is_open_task = block["kind"] == "task" and block["state"] == "open"
    return is_open_task and key in ids and has_hour(block) and not subtasks.below(key)

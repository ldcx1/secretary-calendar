"""The tasks in a plan (planner.py): which ones get an hour, and where."""

from typing import NamedTuple

from . import clock
from .room import IN_ANY_FRAME, name_of
from .subtasks import has_hour, place_and_list

NO_DAY = "9999"  # sorts after each day


class Need(NamedTuple):
    """What a task needs. `inside`: the names of the blocks in which it can stand (room.py), the best one first."""

    minutes: int
    part: str
    places: list
    days: list
    subtask_before: tuple | None
    inside: list
    only_inside: bool
    why: str | None


class TaskPlanner:
    """Gives the tasks their hours. `ids`: the tasks that somebody chose. `wishes`: see `planner.plan`."""

    def __init__(self, draft, subtasks, ids, wishes):
        self.draft = draft
        self.room = draft.room
        self.subtasks = subtasks
        self.ids = ids
        self.wishes = wishes
        self.open_tasks = {task["id"]: task for task in draft.cal.tasks({"kinds": ["task"]})}
        self.asked_ids = set()
        self.planned_ends = {}
        self.waiting = 0

    def place(self, dated, fill, order):
        asked = [task for task in self.open_tasks.values() if self._is_asked_for(task, dated)]
        self.asked_ids = {task["id"] for task in asked}
        fillers = self._tasks_for_frames() if fill else []
        for task in self.subtasks.split(_in_order(asked + fillers, order), self.open_tasks):
            self._place_one(task)
        if self.waiting:
            title = "1 more task" if self.waiting == 1 else f"{self.waiting} more tasks"
            self.draft.miss(
                {"title": title, "owner": None, "minutes": None},
                "No free time is left inside the habit for this list. It has no day, so it waits.",
            )

    def _is_asked_for(self, task, dated):
        if task["id"] in self.ids:
            return True
        return dated and task["all_day"] and str(self.draft.start) <= task["start"] < str(self.draft.end)

    def _tasks_for_frames(self):
        """The tasks without a day whose list has a frame."""
        lists = self.room.lists_with_a_frame()
        fillers = []
        for task in self.open_tasks.values():
            if not task["start"] and task["id"] not in self.asked_ids:
                _, list_id = place_and_list(task, self.subtasks.above(task))
                if f"list:{list_id}" in lists:
                    fillers.append(task)
        return fillers

    def _place_one(self, task):
        need = self._need_of(task)
        time, title_around = self._find_time(need)
        if time:
            self._put(task, need, time, title_around)
        elif need.only_inside:
            self.waiting += 1
        else:
            self._miss(task, need)

    def _need_of(self, task):
        cal = self.draft.cal
        above = self.subtasks.above(task)
        wish = self._wish_for(task, above)
        place, list_id = place_and_list(task, above)
        is_asked_for = any(row["id"] in self.asked_ids for row in (task, *above))
        return Need(
            minutes=wish.get("minutes") or cal.length(task) or cal.usual(task["list_id"]),
            part=wish.get("part", "any"),
            places=[place] if place else [],
            days=self._days_for(task, above, wish),
            subtask_before=self.subtasks.last_before(task, self.open_tasks, self.planned_ends),
            inside=[*(f"item:{parent['id']}" for parent in above), f"list:{list_id}"],
            only_inside=not is_asked_for,
            why=wish.get("why"),
        )

    def _wish_for(self, task, above):
        """Its own wish, or the one of the nearest task above it, without the length: that is for the whole task."""
        if self.wishes.get(task["id"]):
            return self.wishes[task["id"]]
        for parent in above:
            if parent["id"] in self.wishes:
                return {name: value for name, value in self.wishes[parent["id"]].items() if name != "minutes"}
        return {}

    def _days_for(self, task, above, wish):
        """A task stays on its day, and a subtask on the day of the task above it."""
        days = [wish["day"]] if wish.get("day") else [str(day) for day in clock.days(self.draft.start, self.draft.end)]
        if has_hour(task):
            return days
        if task["all_day"]:
            can_leave_its_day = task["id"] in self.ids and task["start"] not in days
            return days if can_leave_its_day else [task["start"]]
        day_above = next((parent["start"][:10] for parent in above if parent["start"]), None)
        return [day_above] if day_above in days else days

    def _find_time(self, need):
        """The time, and the title of the block around it. Free time inside such a block comes first."""
        wanted = (need.minutes, need.part, need.places)
        after = need.subtask_before and need.subtask_before[1]
        for name in need.inside:
            # A task above it can stand in a frame. This frame is not in the way.
            seek = [name, IN_ANY_FRAME] if name.startswith("item:") else [name]
            for day in need.days:
                windows = self.room.inside(day, [name])
                time = self.room.fit(day, *wanted, after=after, seek=seek, windows=windows)
                if time:
                    return time, self.room.title_around(time[0], name)
        if not need.only_inside:
            for day in need.days:
                time = self.room.fit(day, *wanted, after=after)
                if time:
                    return time, None
        return None, None

    def _put(self, task, need, time, title_around):
        self.planned_ends[task["id"]] = time[1]
        stays_where_it_is = has_hour(task) and time[0] == task["start"]
        if stays_where_it_is:
            self.room.take(*time, task)
            return
        where = f" in “{title_around}”" if title_around else ""
        why = need.why or f"The first free {self._in_words(need)}{where}."
        self.draft.place(_line(task, need), time, why, task)

    def _miss(self, task, need):
        when = f"on {name_of(need.days[0])}" if len(need.days) == 1 else "in these days"
        after = f" after “{need.subtask_before[0]}”" if need.subtask_before else ""
        self.draft.miss(_line(task, need), f"No free {self._in_words(need)} {when}{after}.")
        if has_hour(task):
            self.planned_ends[task["id"]] = task["end"]
            self.room.take(task["start"], task["end"], task)

    def _in_words(self, need):
        return self.room.in_words(need.minutes, need.part, need.places)


def _in_order(tasks, order):
    """The order that somebody gave, then the earlier day, the higher priority, and the order of the list."""
    position = {key: number for number, key in enumerate(order)}

    def rank(task):
        return (
            position.get(task["id"], len(order)),
            task["start"] or NO_DAY,
            -task["priority"],
            task["ord"] or 0,
        )

    return sorted(tasks, key=rank)


def _line(task, need):
    return {
        "owner": task["owner"],
        "key": task["key"],
        "title": task["title"],
        "color": task["color"],
        "minutes": need.minutes,
    }

"""The goal of a habit: how much of a week is done, the streak, and what still needs a time."""

from datetime import timedelta

from . import clock
from .habits import plan_on
from .item_fields import length

ONE_WEEK = timedelta(days=7)
WEEKS_ON_A_CARD = 26


def _day_of(block):
    return (block["start"] or block["key"])[:10]


def _is_planned_or_done(block, now):
    """A block that is over and not done helps nobody."""
    if not block["start"]:
        return False
    return block["state"] == "done" or (block["state"] == "open" and block["end"] > now)


def _amount(blocks, goal):
    """In the unit of the goal: hours, or a number of blocks."""
    if goal["kind"] != "hours":
        return len(blocks)
    return round(sum(length(block) or block["minutes"] for block in blocks) / 60, 2)


def _streaks(results):
    """(the streak now, the best one). "kept" makes it longer, "broken" ends it, and "neither" leaves it as it is."""
    streak = 0
    best = 0
    for result in results:
        if result == "kept":
            streak += 1
        if result == "broken":
            streak = 0
        best = max(best, streak)
    return streak, best


def _result_of_day(states, is_past):
    if "done" in states:
        return "kept"
    return "broken" if is_past and "open" in states else "neither"  # a skipped day does not end a streak


def _mark(states, is_past):
    if "done" in states:
        return "done"
    if "skipped" in states:
        return "skipped"
    return "missed" if is_past else "open"


def _wish(habit_id, title, color, plan):
    """A block that has no time yet, for the planner."""
    return {
        "habit": habit_id,
        "title": title,
        "color": color,
        "minutes": plan["minutes"],
        "part": plan["part"],
        "places": plan["places"],
        "frame": bool(plan.get("frame")),
        "inside": plan.get("inside") or [],
    }


class HabitGoalsPart:
    def _start_of_week(self, day):
        return clock.monday(day, self.store.setting("first_day", 0))

    def habit_week(self, habit, day, blocks=None):
        """What a habit has in the week of `day`: the goal, what is done, what is planned."""
        first = self._start_of_week(day)
        after = first + ONE_WEEK
        if blocks is None:
            blocks = self.habit_blocks(first, after, [habit])
        owner = f"habit:{habit['id']}"
        mine = [block for block in blocks if block["owner"] == owner and str(first) <= _day_of(block) < str(after)]
        plan = plan_on(habit, after - timedelta(days=1)) or habit["plans"][0]
        goal = plan["goal"]
        now = clock.wall(self.now())
        done = [block for block in mine if block["state"] == "done"]
        planned = [block for block in mine if _is_planned_or_done(block, now)]
        return {
            "goal": len(goal["days"]) if goal["kind"] == "days" else goal["n"],
            "unit": "hours" if goal["kind"] == "hours" else "times",
            "done": _amount(done, goal),
            "planned": _amount(planned, goal),
        }

    def habit_card(self, habit, day):
        """A habit with its streak and the last months, for the page of the habits."""
        today = self.now().date()
        start = self._start_of_week(today) - WEEKS_ON_A_CARD * ONE_WEEK
        blocks = self.habit_blocks(start, today + ONE_WEEK, [habit])
        states = {}
        for block in blocks:
            states.setdefault(_day_of(block), []).append(block["state"])
        plan = plan_on(habit, today) or habit["plans"][-1]
        has_fixed_days = plan["goal"]["kind"] == "days"
        if has_fixed_days:
            results = [_result_of_day(states[name], name < str(today)) for name in sorted(states)]
        else:
            results = self._results_of_weeks(habit, start, today, blocks)
        streak, best = _streaks(results)
        blocks_have_this_week = start <= day < today + ONE_WEEK
        return {
            **habit,
            "plan": plan,
            "streak": streak,
            "best": best,
            "unit": "days" if has_fixed_days else "weeks",
            "week": self.habit_week(habit, day, blocks if blocks_have_this_week else None),
            "marks": {name: _mark(found, name < str(today)) for name, found in states.items()},
            "total": sum(block["state"] == "done" for block in blocks),
        }

    def _results_of_weeks(self, habit, start, today, blocks):
        results = []
        week = start
        while week <= today:
            found = self.habit_week(habit, week, blocks)
            is_over = week + ONE_WEEK <= today
            if found["done"] >= found["goal"]:
                results.append("kept")
            else:
                results.append("broken" if is_over else "neither")
            week += ONE_WEEK
        return results

    def to_place(self, start, end, blocks=None):
        """The habits that still need a time: a day without an hour, or a week whose goal is not reached yet."""
        if blocks is None:
            blocks = self.habit_blocks(start, end)
        today = self.now().date()
        days = []
        for block in blocks:
            if not block["start"] and block["state"] == "open" and block["key"] >= str(today):
                wish = _wish(block["owner"].removeprefix("habit:"), block["title"], block["color"], block)
                days.append({**wish, "key": block["key"], "day": block["key"][:10], "left": 1, "unit": "times"})
        return days + self._weeks_to_fill(max(start, today), end)

    def _weeks_to_fill(self, start, end):
        habits = self.store.all("habit", "deleted_at IS NULL AND archived = 0", order="ord")
        wishes = []
        week = self._start_of_week(start)
        while week < end:
            for habit in habits:
                plan = plan_on(habit, week + timedelta(days=6))
                if not plan or plan["goal"]["kind"] == "days":
                    continue
                found = self.habit_week(habit, week)
                left = round(found["goal"] - found["planned"], 2)
                if left > 0:
                    wish = _wish(habit["id"], habit["name"], habit["color"], plan)
                    wishes.append({**wish, "key": None, "week": str(week), "left": left, "unit": found["unit"]})
            week += ONE_WEEK
        return wishes

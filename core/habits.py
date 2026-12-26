"""Habits and their plans. `plans` has a version for each change, so the past stays as it was.

A habit with `frame` has room for other things in its block. `inside` names the lists that "Plan" takes them from."""

from . import clock
from .clock import MINUTES_OF_A_DAY, Wrong
from .fields import COLORS, PARTS, body, id_of_new, line, number, one_of

EVERY_DAY = {"kind": "days", "days": [0, 1, 2, 3, 4, 5, 6]}
HIGHEST_GOAL = {"times": 21, "hours": 100}  # in a week
LONGEST = 720  # minutes
MOST_REMINDERS = 5
PLAN_FIELDS = ("minutes", "time", "part", "goal", "places", "frame", "inside")


def plan_on(habit, day):
    """The plan of a habit that counts on this day, or None before its start."""
    for plan in reversed(habit["plans"]):
        if plan["since"] <= str(day):
            return plan
    return None


def _clean_goal(goal):
    kind = one_of(goal.get("kind"), ("days", "times", "hours"), "goal")
    if kind != "days":
        return {"kind": kind, "n": number(goal.get("n"), 1, HIGHEST_GOAL[kind], f"the number of {kind}")}
    weekdays = sorted({number(day, 0, 6, "day") for day in goal.get("days") or []})
    if not weekdays:
        raise Wrong("choose at least one day")
    return {"kind": kind, "days": weekdays}


class HabitsPart:
    plan_on = staticmethod(plan_on)

    def present_habit(self, key):
        """The row of a habit that is not removed."""
        habit = self.store.get("habit", key)
        if not habit or habit["deleted_at"]:
            raise Wrong("this habit is not there any more")
        return habit

    def put_habit(self, data, who):
        """Change the habit with the id in `data`. Without an id, make a new one."""
        key = data.get("id") or id_of_new(data)
        old = self.store.get("habit", key)
        if data.get("id") and not old:
            raise Wrong("this habit is not there any more")
        if old:
            row = {**old, **self._habit_fields(data)}
        else:
            self.room_for("habit")
            row = {
                "id": key,
                "created_at": clock.stamp(),
                "ord": len(self.store.all("habit")),
                "archived": 0,
                **self._habit_fields({"name": None, "color": "green", **data}),
            }
        if not old or any(name in data for name in PLAN_FIELDS):
            row["plans"] = self._new_plans(data, old)
        with self.store.change(who, f"Habit: {row['name']}") as change:
            change.put("habit", row)
        return self.store.get("habit", row["id"])

    def drop_habit(self, key, who):
        habit = self.store.get("habit", key)
        if not habit:
            raise Wrong("this habit is not there any more")
        with self.store.change(who, f"Remove habit: {habit['name']}") as change:
            change.put("habit", {"id": key, "deleted_at": clock.stamp()})

    def _habit_fields(self, data):
        fields = {}
        if "name" in data:
            fields["name"] = line(data["name"], 80)
            if not fields["name"]:
                raise Wrong("a name is missing")
        if "color" in data:
            fields["color"] = one_of(data["color"], COLORS, "color")
        if "note" in data:
            fields["note"] = body(data["note"], 2000)
        if "archived" in data:
            fields["archived"] = int(bool(data["archived"]))
        if "remind" in data:
            reminders = [number(minutes, 0, MINUTES_OF_A_DAY, "remind") for minutes in data["remind"] or []]
            fields["remind"] = reminders[:MOST_REMINDERS]
        return fields

    def _new_plans(self, data, old):
        """A change counts from today. The plans before it stay."""
        today = str(self.now().date())
        since = today if old else str(data.get("since") or today)
        plans = old["plans"] if old else []
        last_plan = plans[-1] if plans else {}
        wanted = {name: data[name] for name in PLAN_FIELDS if name in data}
        plan = {"since": since, **self._clean_plan({**last_plan, **wanted})}
        clock.to_day(since)
        return [*(earlier for earlier in plans if earlier["since"] < since), plan]

    def _clean_plan(self, data):
        goal = _clean_goal(data.get("goal") or EVERY_DAY)
        time = data.get("time") or None
        if time:
            clock.minutes_of(time)
        places = list(data.get("places") or [])
        lists = list(data.get("inside") or [])
        for table, keys in (("place", places), ("list", lists)):
            for key in keys:
                if not self.store.get(table, key):
                    raise Wrong(f"this {table} does not exist")
        return {
            "minutes": number(data.get("minutes", 30), 1, LONGEST, "length"),
            "time": time,
            "part": one_of(data.get("part") or "any", PARTS, "part"),
            "goal": goal,
            "places": places,
            "frame": bool(data.get("frame")),
            "inside": lists,
        }

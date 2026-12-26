"""All that stands out in the calendar. Fixed rules find it. No model takes part, and nothing leaves this machine.

Nothing here says something about health, mood or character."""

from .rules_days import best_place, best_weekday, full_days
from .rules_focus import best_hours, focus_lately, longest_rounds
from .rules_habits import best_time_of_habits
from .rules_plan import late_start, real_length
from .rules_waiting import oldest_task, pushed_task, tasks_with_a_day

# In this order the findings come on the first day. After that, the one that you did not see for the longest time
# comes first.
RULES = {
    "habit": best_time_of_habits,
    "real": real_length,
    "hours": best_hours,
    "pushed": pushed_task,
    "full": full_days,
    "place": best_place,
    "long": longest_rounds,
    "wait": tasks_with_a_day,
    "lately": focus_lately,
    "late": late_start,
    "weekday": best_weekday,
    "oldest": oldest_task,
}


def findings(facts):
    """A finding has the texts and the chart of its card, the rows behind it, and in `use` what its button needs."""
    found = []
    for rule, find in RULES.items():
        for finding in find(facts):
            finding["act"]["asks"] = _gives_a_proposal(finding)
            found.append({**finding, "rule": rule, "since": str(facts.patterns_since)})
    return found


def _gives_a_proposal(finding):
    """A new length or a new gap is a setting. All other buttons ask first."""
    if finding["act"]["do"] != "use":
        return False
    return not finding["use"].get("length") and not finding["use"].get("gap")

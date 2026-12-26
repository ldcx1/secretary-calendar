"""The filter of a task list: what it may hold, and which items it lets through."""

from datetime import timedelta

from .fields import line, one_of

WHENS = ("today", "tomorrow", "week", "overdue", "none", "dated")
STATES = ("open", "done", "wont", "all")
MOST_VALUES = 50


def clean_query(query):
    clean = {}
    for name in ("lists", "tags", "priority", "kinds"):
        if query.get(name):
            values = [value if isinstance(value, int) else line(value, 60) for value in query[name]]
            clean[name] = values[:MOST_VALUES]
    if query.get("when"):
        clean["when"] = one_of(query["when"], WHENS, "when")
    if query.get("text"):
        clean["text"] = line(query["text"], 100)
    if query.get("state"):
        clean["state"] = one_of(query["state"], STATES, "state")
    return clean


def is_wanted(row, query, archived_lists):
    """All parts of the filter that do not depend on the day. A repeat has a state for each day, so it goes through."""
    state = query.get("state", "open")
    if state not in ("all", row["state"]) and not row["rrule"]:
        return False
    if row["list_id"] in archived_lists and "lists" not in query:
        return False
    words = query.get("text", "").lower().split()
    is_task_or_note = row["kind"] in ("task", "note")
    if not is_task_or_note and not words and "kinds" not in query:
        return False
    return _has_wanted_values(row, query) and _has_words(row, words)


def _has_wanted_values(row, query):
    values = {
        "lists": [row["list_id"]],
        "priority": [row["priority"]],
        "kinds": [row["kind"]],
        "tags": row["tags"] or [],
    }
    return all(set(values[name]) & set(query[name]) for name in values if name in query)


def _has_words(row, words):
    if not words:
        return True
    steps = [step["text"] for step in row["checklist"] or []]
    text = " ".join([row["title"], row["note"] or "", *(row["tags"] or []), *steps]).lower()
    return all(word in text for word in words)


def is_at(when, item, today):
    """Does the item belong to "today", "overdue" and so on? Without a choice, each one does."""
    day = (item["start"] or "")[:10]
    match when:
        case "today":
            return bool(day) and day <= str(today)
        case "tomorrow":
            return day == str(today + timedelta(days=1))
        case "week":
            return bool(day) and day < str(today + timedelta(days=7))
        case "overdue":
            return is_late(item, today)
        case "dated":
            return bool(day)
        case "none":
            return not day
    return True


def is_late(item, today):
    if not item["start"] or item["state"] != "open" or item["kind"] != "task":
        return False
    if item["all_day"]:
        return item["end"] <= str(today)
    return item["start"][:10] < str(today)

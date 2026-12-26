"""Orders for a language model about one task: make it clear, or prepare a special day."""

import re
from datetime import timedelta

from . import propose, special
from .ask_model import TITLE, WHY, ask, list_schema, object_schema
from .assist_view import get_task, round_minutes, view_task_with_note, view_wish
from .clock import Wrong
from .fields import line

MOST_TASKS = 10
MOST_KNOWN_TAGS = 60

ENHANCE = (
    "Make this task clear. title: starts with a verb, short, keeps names and numbers. note: only facts from the input, "
    "empty if there is nothing to add. steps: 2 to 6 small steps, only if the task is larger than one step. minutes: "
    "how long a person needs, a multiple of 5. tags: from known_tags when they fit. why: one short sentence."
)
CLEAR_TASK = object_schema(
    ["title"],
    title=TITLE,
    note={"type": "string", "maxLength": 1500},
    steps=list_schema({"type": "string", "maxLength": 120}, most=8),
    minutes={"type": "integer", "minimum": 5, "maximum": 480},
    tags=list_schema({"type": "string", "maxLength": 30}, most=4),
    why=WHY,
)

GIFTS = (
    "Give 4 to 6 different ideas for a gift. Use what the details say about the person: likes, sizes, what to avoid. "
    "The details can name gifts of earlier years: do not repeat them. title: a task that starts with a verb, for "
    "example to choose a gift. "
)
STEPS = "Say in 3 to 7 small steps what to prepare for this day. title: a task that starts with a verb. "
IDEAS = "ideas: short lines. days_before: how many days before the day this task must be done. why: one short sentence."
IDEAS_FOR_A_DAY = object_schema(
    ["title", "ideas"],
    title=TITLE,
    why=WHY,
    ideas=list_schema({"type": "string", "maxLength": 160}, most=8),
    days_before={"type": "integer", "minimum": 1, "maximum": 30},
)


def enhance(cal, model, ids, wish=""):
    """A clearer title, a short note, steps, a length and tags for each task."""
    known_tags = cal.start()["tags"][:MOST_KNOWN_TAGS]
    lines, missed = [], []
    for key in ids[:MOST_TASKS]:
        task = get_task(cal, key)
        data = {
            "task": view_task_with_note(cal, task),
            "known_tags": known_tags,
            "wish_of_the_owner": view_wish(wish),
        }
        answer = ask(model, ENHANCE, data, CLEAR_TASK)
        change = {
            "do": "edit",
            "owner": f"item:{key}",
            "key": task["start"][:10] if task["rrule"] else None,
            "set": _clearer_fields(cal, task, answer),
            "why": answer.get("why", ""),
        }
        try:
            lines.append(propose.check(cal, change))
        except Wrong as error:
            missed.append({"title": task["title"], "why": str(error)})
    return lines, missed


def _clearer_fields(cal, task, answer):
    tags = [*(task["tags"] or []), *answer.get("tags", [])]
    fields = {"title": answer["title"], "steps": answer.get("steps", []), "tags": list(dict.fromkeys(tags))}
    if answer.get("note") and not task["note"]:  # a note that you wrote is never replaced
        fields["note"] = answer["note"]
    if answer.get("minutes") and not cal.length(task):
        fields["minutes"] = round_minutes(answer["minutes"], least=5)
    return fields


def prepare(cal, model, key, wish=""):
    """A task before a special day: ideas for a gift, or what to prepare."""
    row = get_task(cal, key)
    today = cal.now().date()
    day = special.coming(row, today) if row["kind"] == "special" else None
    if not day or day < today:
        raise Wrong("choose a special day that still comes")
    is_gift = row["special"]["type"] in ("birthday", "anniversary")
    data = {
        "special_day": {
            "title": row["title"],
            "type": row["special"]["type"],
            "date": str(day),
            "in_days": (day - today).days,
            "years": special.years(row["special"], day),
        },
        "details": (row["note"] or "")[:6000],
        "wish_of_the_owner": view_wish(wish),
    }
    answer = ask(model, (GIFTS if is_gift else STEPS) + IDEAS, data, IDEAS_FOR_A_DAY)
    ideas = [idea for idea in dict.fromkeys(line(idea, 160) for idea in answer["ideas"]) if idea]
    if is_gift:
        ideas = _new_ideas(ideas, row["note"] or "")
    if not ideas:
        raise Wrong("the model had no new idea")
    days_before = answer.get("days_before", 7 if is_gift else 3)
    task = {
        "title": answer["title"],
        "start": str(max(today, day - timedelta(days=days_before))),
        "all_day": True,
        "list_id": row["list_id"],
        "checklist": [{"text": idea} for idea in ideas],
    }
    return [propose.check(cal, {"do": "add", "why": answer.get("why", ""), "item": task})]


def _new_ideas(ideas, details):
    """Without the gifts that stand in the details: all words of the idea are in one line there."""
    known = [_words(detail) for detail in details.splitlines()]
    return [idea for idea in ideas if not any(_words(idea) <= words for words in known)]


def _words(text):
    return set(re.findall(r"\w{3,}", text.lower()))

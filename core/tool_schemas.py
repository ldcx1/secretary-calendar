"""The tools of an agent as a model sees them: names, texts and arguments."""

DAY = {"type": "string", "description": "A day, YYYY-MM-DD. Without it: today"}
UNTIL = {"type": "string", "description": "The last day, YYYY-MM-DD. Without it: only the first day"}
MOST_CHANGES = 50
KINDS_OF_CHANGE = ("add", "place", "edit", "done", "stay")


def _tool(name, description, arguments, required=()):
    return {
        "name": name,
        "description": description,
        "parameters": {
            "type": "object",
            "properties": arguments,
            "required": list(required),
            "additionalProperties": False,
        },
    }


SCHEMAS = [
    _tool(
        "calendar_show",
        "Show the calendar of some days (31 at most): events, tasks and habits with their hours, the place of each day "
        "(home, office, ...), free time, and habits that still need a time. A block with `frame` is a habit in which "
        "other things may stand, for example the hours at work: they do not overlap with it. Use the owner and key of "
        "a block to change it with calendar_change. `stays`: times with other places than in the normal week. The "
        "answer says what day and hour it is.",
        {"from": DAY, "to": UNTIL},
    ),
    _tool(
        "calendar_tasks",
        "Find tasks and notes. Without a filter: all open tasks. Habits are in calendar_show.",
        {
            "text": {"type": "string", "description": "Words that must be in it"},
            "when": {
                "type": "string",
                "enum": ["today", "tomorrow", "week", "overdue", "none", "dated"],
                "description": "none: tasks without a day",
            },
            "kind": {
                "type": "string",
                "enum": ["task", "note", "event", "special"],
                "description": "special: birthdays, anniversaries, paydays and countdowns, each with its next day",
            },
            "list": {"type": "string", "description": "The name of a list"},
            "tag": {"type": "string"},
            "state": {"type": "string", "enum": ["open", "done"]},
        },
    ),
    _tool(
        "calendar_task",
        "One task with all of it: note, steps, tasks below it.",
        {"id": {"type": "string"}},
        required=["id"],
    ),
    _tool(
        "calendar_plan",
        "Find times for habits and tasks with the fixed rules of the calendar. Use this and do not calculate times "
        "yourself. The result is a proposal: the person says yes or no in the calendar.",
        {
            "from": DAY,
            "to": UNTIL,
            "habits": {"type": "boolean", "description": "Also the habits. Default true"},
            "tasks": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Ids of tasks that need a time. Tasks with a day but no hour are always in the plan",
            },
        },
    ),
    _tool(
        "calendar_change",
        "Add or change tasks and events, and where the person will be. The changes become a proposal, and the person "
        "says yes or no in the calendar. "
        "Times are on the clock of the person, without a zone. "
        'Each change is one of: {"do":"add","item":{"title","kind":"task|event","start":"YYYY-MM-DDTHH:MM" (or '
        '"YYYY-MM-DD" for the whole day),"end" or "minutes","list":"its name","note","steps":[text],"tags":[text],'
        '"priority":0|1|3|5,"parent_id":"id of the task above"}}, or a special day: {"do":"add","item":{"title",'
        '"kind":"special","start":"YYYY-MM-DD" (only for a countdown),"special":{"type":"birthday|anniversary",'
        '"month","day","year"} or {"type":"payday","day":1-31|"last","weekend":"stay|before|after"} or '
        '{"type":"countdown"}}}, {"do":"place","owner","key","start","end" or "minutes"} (give a task or a habit a '
        'time; owner and key come from calendar_show), {"do":"edit","owner","set":{"title","note","tags","minutes",'
        '"priority","steps":[text],"special","add_to_note":"one more line below the note"}} (minutes only for a task '
        "without an hour, else use place. note replaces the old one, so give note or add_to_note, not both), "
        '{"do":"done","owner","key"} (it closes the open subtasks too), {"do":"stay","place":"its name" (or '
        '"new_place" for one that is not there yet, or "no place"),"first":"YYYY-MM-DD","last":"YYYY-MM-DD","hours":'
        '["11:00","19:00"] (only for a part of the day),"weekdays":[0-6] (0 is Monday, only for some days of the '
        "week)} (the person is at another place than in the normal week, for one day, a trip or some weeks. With the "
        'id of a stay from calendar_show it changes that one, and with "remove":true it takes it away). Give a short '
        "why for each. "
        "There is no delete for tasks, and a new repeat is only possible on the page.",
        {
            "title": {"type": "string", "description": "What these changes do, in a few words"},
            "changes": {
                "type": "array",
                "maxItems": MOST_CHANGES,
                "items": {
                    "type": "object",
                    "properties": {
                        "do": {"type": "string", "enum": list(KINDS_OF_CHANGE)},
                        "owner": {"type": "string"},
                        "key": {"type": "string", "description": "The day of a repeat. Only when the block has one"},
                        "start": {"type": "string"},
                        "end": {"type": "string"},
                        "minutes": {"type": "integer"},
                        "set": {"type": "object"},
                        "item": {"type": "object"},
                        "place": {"type": "string"},
                        "new_place": {"type": "string"},
                        "first": {"type": "string"},
                        "last": {"type": "string"},
                        "hours": {"type": "array", "items": {"type": "string"}},
                        "weekdays": {"type": "array", "items": {"type": "integer"}},
                        "id": {"type": "string", "description": "The id of a stay"},
                        "remove": {"type": "boolean"},
                        "why": {"type": "string"},
                    },
                    "required": ["do"],
                },
            },
        },
        required=["title", "changes"],
    ),
    _tool(
        "calendar_undo",
        "Take back your own last change in a list where you may write. It cannot take back what a person did.",
        {},
    ),
]

OWN_PROPOSALS = _tool(
    "calendar_proposals",
    "What became of your own proposals: the ones that wait, then the newest of the others. Each line is open, used "
    "(the person said yes), refused, or lost (the task changed since).",
    {},
)

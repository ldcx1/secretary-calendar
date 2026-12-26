"""The tools of an agent. They read, and they propose. No tool deletes something.

A change becomes a proposal that waits for a yes. One exception: a list that you set to "agents may write"."""

import hashlib
import json

from . import planner, propose
from .clock import Wrong
from .fields import line as one_line
from .fields import one_of
from .tool_answers import days_of, find, id_of_task, ids_of_list, one, show
from .tool_schemas import KINDS_OF_CHANGE, MOST_CHANGES, OWN_PROPOSALS, SCHEMAS

# An AI program has no chat beside the calendar, where the person could tell it what became of a proposal.
OVER_MCP = [*SCHEMAS, OWN_PROPOSALS]
MOST_PROPOSALS = 20
MOST_LETTERS = 200_000  # of one proposal, as JSON: the page loads all that wait
WAITS_ALREADY = "waits for a yes of the person already: you sent the same before. There is no second proposal"


def call(cal, name, args, who, talk=None):
    """Run a tool. The answer is always JSON. An error is an answer that the agent can read and repair."""
    try:
        answer = run(cal, name, args, who, talk)
    except Wrong as error:
        answer = {"error": str(error)}
    return json.dumps(answer, ensure_ascii=False)


def run(cal, name, args, who, talk=None, may_write=True):
    """`talk`: what the session of the agent talks about (talk.py). There it only proposes, also in a list where agents
    may write. The same is so without `may_write`."""
    args = args if isinstance(args, dict) else {}
    _check_names(name, args)
    match name:
        case "calendar_show":
            return show(cal, args)
        case "calendar_tasks":
            return find(cal, args)
        case "calendar_task":
            return one(cal, args)
        case "calendar_plan":
            return plan(cal, args, who, talk)
        case "calendar_change":
            return change(cal, args, who, talk, may_write)
        case "calendar_undo":
            return undo(cal, who, talk)
        case "calendar_proposals":
            return {"proposals": propose.states_of(cal, who)}


def _check_names(name, args):
    schema = next((schema for schema in OVER_MCP if schema["name"] == name), None)
    if schema is None:
        raise Wrong("there is no tool with this name")
    known = schema["parameters"]["properties"]
    unknown = [str(field)[:40] for field in args if field not in known]
    if unknown:  # without this, a search with a wrong word finds everything
        raise Wrong(f"unknown parameter: {', '.join(unknown[:5])}. This tool knows: {', '.join(known) or 'none'}")
    for field, value in args.items():
        if value and "enum" in known[field]:  # and a search with a wrong value finds nothing
            one_of(value, known[field]["enum"], field)


def plan(cal, args, who, talk=None):
    start, end = days_of(cal, args)
    with_habits = args.get("habits", True) is not False
    ids = [id_of_task(cal, given) for given in args.get("tasks") or []]
    found = planner.plan(cal, str(start), str(end), habits=with_habits, ids=ids)
    missed = found["missed"]
    if not found["lines"]:
        return {"lines": [], "did_not_fit": missed, "state": "there is nothing to place"}
    lines = [propose.check(cal, placed) for placed in found["lines"][:MOST_CHANGES]]
    if len(found["lines"]) > MOST_CHANGES:
        missed = [*missed, {"title": "The later days", "why": f"A proposal has {MOST_CHANGES} changes at most"}]
    title = f"Plan {start} to {args['to']}" if args.get("to") else f"Plan {start}"
    request = _mark_of([title, found["lines"]])
    return {**_propose(cal, "plan", who, talk, title, lines, request, missed=missed), "did_not_fit": missed}


def change(cal, args, who, talk=None, may_write=True):
    changes = args.get("changes")
    if not isinstance(changes, list) or not changes:
        raise Wrong("changes must be a list with one change or more")
    if len(changes) > MOST_CHANGES:
        raise Wrong(f"{MOST_CHANGES} changes at most")
    title = one_line(args.get("title"), 120) or "Changes"
    request = _mark_of([title, changes])
    first = None if talk else _waiting_from(cal, who, request)
    if first:  # before the changes are read: since then, an hour in them can be over
        return {**_what_waits(cal, first), "state": WAITS_ALREADY, "refused": first["scope"]["refused"]}
    lines, refused = _read_changes(cal, changes)
    if not lines:
        raise Wrong("; ".join(refused[:8]))
    written = _write_at_once(cal, who, title, lines) if may_write and not talk else None
    if written:
        return {"done": len(lines), "refused": refused, "undo": "calendar_undo takes this back", "change": written}
    answer = _propose(cal, "change", who, talk, title, lines, request, missed=[], refused=refused)
    return {**answer, "refused": refused}


def _write_at_once(cal, who, title, lines):
    """The id of the change, or None when the person must say yes. The look at the lists is in the change: so nobody
    closes a list between the look and the change."""
    with cal.store.change(who, f"{who.partition(':')[2] or who}: {title}") as change:
        if not _agents_may_write(cal, lines):
            return None
        for line in lines:
            propose.use_line(cal, line, who)
    return change.id


def _read_changes(cal, changes):
    """The good lines, and for each other one the reason."""
    lines, refused = [], []
    for number, given in enumerate(changes, 1):
        try:
            lines.append(_read_change(cal, given))
        except Wrong as error:
            refused.append(f"change {number}: {error}")
    return lines, refused


def _read_change(cal, given):
    if isinstance(given, dict):
        if given.get("do") == "order":
            raise Wrong("only a person sorts a list")
        one_of(given.get("do"), KINDS_OF_CHANGE, "do")
        if isinstance(given.get("item"), dict):
            given = {**given, "item": _in_words_of_the_calendar(cal, given["item"])}
    return propose.check(cal, given)


def _in_words_of_the_calendar(cal, item):
    """An agent gives the name of a list, and `steps` as in "edit"."""
    item = dict(item)
    name = item.pop("list", None)
    steps = item.pop("steps", None)
    if name:
        item["list_id"] = ids_of_list(cal, name)[0]
    if steps:
        item["checklist"] = steps
    return item


def _agents_may_write(cal, lines):
    """Are all changes in lists where agents may write? Habits, events, special days and orders always need a yes."""
    rights = _rights_of_lists(cal)
    return all(_is_free_to_write(cal, line, rights) for line in lines)


def _is_free_to_write(cal, line, rights):
    changed = _items_of(cal, line)
    if not changed:
        return False
    needs_a_yes = changed[0]["kind"] in ("event", "special") or changed[0].get("rrule")
    return not needs_a_yes and all(rights.get(item["list_id"]) == "write" for item in changed)


def _items_of(cal, line):
    """The item of a line, and the other items that this line changes: each one can be in another list."""
    if line["do"] == "add":
        item = {"list_id": "inbox", **line["item"]}
        parent = item.get("parent_id") and cal.store.get("item", item["parent_id"])
        return [item, parent] if parent else [item]
    if not line.get("owner", "").startswith("item:"):
        return []
    item = cal.store.get("item", line["owner"].removeprefix("item:"))
    return [item, *_all_below(cal, item)] if line["do"] == "done" else [item]


def _all_below(cal, item):
    """A task that is done closes them too."""
    subtasks = cal.below(item["id"])
    return subtasks + [row for subtask in subtasks for row in _all_below(cal, subtask)]


def _propose(cal, kind, who, talk, title, lines, request, **scope):
    """Keep the proposal, and say what waits. In a talk it replaces the one before. Outside of a talk, the same request
    makes no second one while the first one waits, and an agent has only some that wait."""
    if len(json.dumps(lines)) > MOST_LETTERS:
        raise Wrong(f"these changes have more than {MOST_LETTERS} letters. Send fewer of them at one time")
    # One change for all of it: two requests at one moment make one proposal, and after an error there is none.
    with cal.store.change(who, f"Proposal: {title}"):
        if talk:
            scope |= propose.replace(cal, talk, lines, who)
            return _what_waits(cal, propose.store(cal, kind, who, title, lines, scope=scope))
        first = _waiting_from(cal, who, request)
        if first:
            return _what_waits(cal, first)
        if len(propose.waiting_of(cal, who)) >= MOST_PROPOSALS:
            raise Wrong(f"{MOST_PROPOSALS} of your proposals wait already. The person must answer them first")
        return _what_waits(cal, propose.store(cal, kind, who, title, lines, scope={**scope, "request": request}))


def _mark_of(request):
    return hashlib.sha256(json.dumps(request, sort_keys=True).encode()).hexdigest()


def _waiting_from(cal, who, request):
    """The proposal that the same request made before, when it still waits."""
    return next((row for row in propose.waiting_of(cal, who) if row["scope"].get("request") == request), None)


def _what_waits(cal, proposal):
    """The answer to an agent whose changes became a proposal."""
    lines = propose.warn(cal, [dict(line) for line in proposal["lines"] if line["state"] == "open"])
    answer = {
        "proposal": proposal["id"],
        "state": "waits for a yes of the person in the calendar. Nothing changed yet",
        "lines": [_short_line(line) for line in lines],
        "warnings": [f"{line['title']}: {line['warn']}" for line in lines if line.get("warn")],
    }
    left_out = proposal["scope"].get("left")
    if left_out:
        answer["left_out"] = left_out
        answer["about_left_out"] = "The proposal before had these too. When they must stay, send all lines again"
    return answer


def _short_line(line):
    times = {"start": line["start"], "end": line["end"]} if line.get("start") else {}
    return {"do": line["do"], "title": line["title"], **times, "why": line["why"]}


def undo(cal, who, talk=None):
    if talk:
        raise Wrong("in this talk you only propose. The person can take a change back in the calendar")
    for made in cal.store.changes(20, who):
        if not made["undone_at"] and not made["title"].startswith(("Undo", "Proposal")):
            with cal.store.change(who, f"Undo: {made['title']}"):
                _check_lists_of(cal, made["id"])
                return {"undone": cal.store.undo(made["id"], who)}
    raise Wrong("you made no change that can be taken back")


def _check_lists_of(cal, change_id):
    """The person can close a list after the change. Then this change is the person's to take back."""
    rows = json.loads(cal.store.stored_change(change_id)["rows"])
    lists = {row["list_id"] for table, _, *states in rows if table == "item" for row in states if row}
    rights = _rights_of_lists(cal)
    if any(rights.get(list_id) != "write" for list_id in lists):
        raise Wrong("you may not write in this list any more. Only the person can take the change back")


def _rights_of_lists(cal):
    return {row["id"]: row["agent"] for row in cal.store.all("list")}

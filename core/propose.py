"""Proposals: changes that wait for a yes. The planner, a model and an agent all use this one form.

A line is one change that you accept or refuse alone:
  place  {owner, key, start, end}             a habit or a task gets a time
  edit   {owner, set: {title, note, tags, minutes, priority, steps, special, add_to_note}}
                                              better words, more steps, a new line below the note
  add    {item: {title, start, end, minutes, list_id, parent_id, note, tags, priority, kind, special}}
  done   {owner, key}
  order  {list_id, ids}
  stay   {stay: {id, place, first, last, hours, weekdays, name}, new_place, remove}
                                              where you will be, on one day or on more (proposal_places.py)
Each line keeps what was there before. If that changed since, the line is not used."""

import json
import logging

from . import clock, proposal_places
from .clock import Wrong
from .fields import body, note_with
from .fields import line as one_line
from .item_states import open_below
from .proposal_lines import check, is_habit, move_to_zone, stored_before, title_now
from .proposal_warnings import warn
from .store import new_id

log = logging.getLogger(__name__)
MOST_LISTED = 30


def store(cal, kind, by, title, lines, note="", scope=None, state="open", key=None, error=None):
    """Keep a proposal. Lines that wait are all of it: nothing in the calendar changes."""
    row = {
        "id": key or new_id(),
        "kind": kind,
        "by": by,
        "title": one_line(title, 120),
        "note": body(note, 1500),
        "scope": scope or {},
        "lines": lines,
        "state": state,
        "error": error and one_line(error, 300),
        "created_at": clock.stamp(),
    }
    with cal.store.change(by, f"Proposal: {row['title']}") as change:
        change.put("proposal", row)
    return row


def store_plan(cal, title, lines, who, **scope):
    """A proposal of the planner. It takes the place of the last one that waits."""
    for old in open_ones(cal):
        if old["by"] == "planner":
            answer(cal, old["id"], [], "all", who)
    return store(cal, "plan", "planner", title, lines, scope=scope)


def open_ones(cal):
    proposals = cal.store.all("proposal", "state IN ('open', 'working', 'failed')", order="created_at DESC")
    for proposal in proposals:
        if proposal["state"] == "open":
            _bring_up_to_date(cal, proposal)
    return proposals


def _bring_up_to_date(cal, proposal):
    """The name that a task has now, and what is not good about the times."""
    try:
        for line in proposal["lines"]:
            if line.get("owner") and line["state"] == "open":
                line["title"] = title_now(cal, line)
        warn(cal, proposal["lines"])
    except Exception as error:  # one bad line must not hide all other proposals: the person refuses it on the page
        log.warning("the proposal %s cannot be read: %s", proposal["id"], type(error).__name__)


def waiting_of(cal, by):
    return cal.store.all("proposal", "state = 'open' AND \"by\" = ?", (by,))


def state_of(cal, key, by):
    """What became of a proposal. `by`: only when it is a proposal of this program."""
    proposal = cal.store.get("proposal", key)
    if not proposal or by not in (None, proposal["by"]):
        raise LookupError(key)
    return _what_became(proposal)


def states_of(cal, by):
    """What became of the proposals of this program: first the ones that wait, then the newest of the others."""
    order = f"state = 'closed', created_at DESC, rowid DESC LIMIT {MOST_LISTED}"
    mine = cal.store.all("proposal", "state IN ('open', 'closed') AND \"by\" = ?", (by,), order)
    return [_what_became(proposal) for proposal in mine]


def _what_became(proposal):
    """Each line is open, used, refused or lost."""
    lines = [{name: line.get(name) for name in ("do", "title", "start", "end", "state")} for line in proposal["lines"]]
    return {"id": proposal["id"], "title": proposal["title"], "state": proposal["state"], "lines": lines}


def of_talk(cal, about):
    """The newest proposal of this talk (talk.py), also when it is answered."""
    newest_first = cal.store.all(
        "proposal", "json_extract(scope, '$.talk') = ?", (about,), order="created_at DESC, rowid DESC"
    )
    return newest_first[0] if newest_first else None


def discuss(cal, key, about):
    """The person discusses this proposal: the next one of the talk replaces it."""
    proposal = cal.store.get("proposal", key)
    if not proposal or proposal["state"] != "open":
        return
    scope = json.dumps({**(proposal["scope"] or {}), "talk": about}, ensure_ascii=False, sort_keys=True)
    with cal.store.open() as db:  # it changes nothing, so it is not in the list of changes
        db.execute("UPDATE proposal SET scope = ? WHERE id = ?", (scope, key))


def replace(cal, about, lines, who):
    """Close the proposals of this talk that wait. Gives the scope of the new one: in `left` are the titles that the old
    ones had and the new one does not have, and `card` is the finding of "Numbers" that all of them come from."""
    new = {_subject(line) for line in lines}
    left = []
    card = {}
    for old in cal.store.all("proposal", "state = 'open' AND json_extract(scope, '$.talk') = ?", (about,)):
        left += [line["title"] for line in old["lines"] if line["state"] == "open" and _subject(line) not in new]
        if "card" in old["scope"]:
            card = {"card": old["scope"]["card"]}
        with cal.store.change(who, f"Replaced: {old['title']}") as change:
            change.put("proposal", {"id": old["id"], "state": "closed"})
    return {"talk": about, "left": list(dict.fromkeys(left)), **card}


def _subject(line):
    """Two lines with the same subject are two versions of one change."""
    if line.get("owner"):
        return line["do"], line["owner"], line.get("key")
    if line["do"] == "stay":
        return line["do"], line["stay"].get("id") or line["start"]
    return line["do"], line["title"]


def answer(cal, key, yes, no, who, moved=None):
    """Your answer: use the lines in `yes`, refuse the lines in `no`, and each of them can be "all".
    `moved`: {line: {start, end}} when you changed a time first. All that is used is one step for "undo".
    `below` in the answer: the tasks that are done together with a task above them."""
    title = _waiting_proposal(cal, key)["title"]
    failed = []
    below = []
    with cal.store.change(who, f"{'Yes' if yes else 'No'} to: {title}") as change:
        # The same yes can come twice at one moment. Only in the change it is sure that nobody else answers.
        proposal = _waiting_proposal(cal, key)
        waiting = [line for line in proposal["lines"] if line["state"] == "open"]
        all_ids = [line["id"] for line in waiting]
        accepted = all_ids if yes == "all" else yes
        refused = all_ids if no == "all" else no
        for line in waiting:
            if line["id"] in accepted:
                _change_time(cal, line, (moved or {}).get(line["id"]))
                try:
                    use_line(cal, line, proposal["by"])
                    line["state"] = "used"
                    below += [task["title"] for task in line.get("below", [])]
                except Wrong as error:
                    line["state"] = "lost"
                    failed.append(f"{line['title']}: {error}")
            elif line["id"] in refused:
                line["state"] = "refused"
        states = [line["state"] for line in waiting]
        left = states.count("open")
        change.put("proposal", {"id": key, "lines": proposal["lines"], "state": "open" if left else "closed"})
    return {"used": states.count("used"), "below": below, "failed": failed, "left": left, "change": change.id}


def _waiting_proposal(cal, key):
    proposal = cal.store.get("proposal", key)
    if not proposal or proposal["state"] not in ("open", "failed"):
        raise Wrong("this proposal is closed")
    return proposal


def _change_time(cal, line, time):
    """The person moved the block in the proposal before the yes."""
    if not time:
        return
    if line["do"] == "place":
        checked = check(cal, {**line, "start": time.get("start"), "end": time.get("end")})
        line.update(start=checked["start"], end=checked["end"])
    elif line["do"] == "add" and line["item"].get("start") and line["item"]["kind"] != "special":
        line["item"] = {**line["item"], "start": time["start"], "end": time["end"]}


def use_line(cal, line, who):
    """Do one line. The caller has an open change."""
    match line["do"]:
        case "add":
            cal.add(line["item"], who)
        case "order":
            cal.order(line["ids"], who)
        case "done":
            _use_done(cal, line, who)
        case "edit":
            _use_edit(cal, line, who)
        case "place":
            _use_place(cal, line, who)
        case "stay":
            proposal_places.use(cal, line, who)


def _unchanged_row(cal, line):
    """The task or habit of a line. It stops when somebody changed what the line changes."""
    row, block = stored_before(cal, line["owner"], line["key"])
    then = line["before"]
    has_same_time = all(block[name] == then.get(name) for name in block)
    has_same_words = all(row[name] == then.get(name) for name in line.get("set", {}) if name in row)
    if not has_same_time or not has_same_words:
        raise Wrong("it was changed since")
    return row


def _use_done(cal, line, who):
    row = _unchanged_row(cal, line)
    if is_habit(row):
        cal.set_occurrence(row["id"], line["key"], {"state": "done"}, who)
        return
    if not row["rrule"]:
        shown = [task["id"] for task in line.get("below", [])]
        now = {task["id"]: task["title"] for task in open_below(cal.store, row["id"])}
        if not now.keys() <= set(shown):
            raise Wrong("it was changed since: more open tasks are below it")
        line["below"] = [{"id": key, "title": now[key]} for key in shown if key in now]
    cal.set_state(row["id"], "done", who, line["key"])


def _use_edit(cal, line, who):
    row = _unchanged_row(cal, line)
    new = line["set"]
    fields = {name: value for name, value in new.items() if name in row}
    if new.get("add_to_note"):
        fields["note"] = note_with(row["note"], new["add_to_note"])
    if new.get("steps"):
        fields["checklist"] = (row["checklist"] or []) + [{"text": text, "done": False} for text in new["steps"]]
    cal.change(row["id"], fields, who, line["key"], "all")


def _use_place(cal, line, who):
    row = _unchanged_row(cal, line)
    start, end = line["start"], line["end"]
    if is_habit(row):
        cal.set_occurrence(row["id"], line["key"], {"start": start, "end": end}, who)
        return
    if row["tz"]:
        start, end = move_to_zone(start, end, cal.zone, row["tz"])
    cal.change(row["id"], {"start": start, "end": end, "all_day": False}, who, line["key"], "one")

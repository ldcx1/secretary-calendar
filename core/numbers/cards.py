"""Which findings stand on the page today. What is remembered for this is no change of the calendar: "undo" does not
see it."""

import json
from datetime import timedelta

CARDS = 3
HIDDEN_DAYS = 28
REMEMBERED_DAYS = 120
MOST_HIDDEN = 500


def read_state(cal):
    return cal.store.setting("numbers") or {}


def change_state(cal, change):
    """Write what `change` makes of the old state."""
    with cal.store.open() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT value FROM setting WHERE key = 'numbers'").fetchone()
        stored = row[0] if row and row[0] else "{}"
        state = change(json.loads(stored))
        if state != json.loads(stored):
            db.execute(
                "INSERT OR REPLACE INTO setting (key, value) VALUES ('numbers', ?)",
                (json.dumps(state, ensure_ascii=False, sort_keys=True),),
            )
        db.execute("COMMIT")
    return state


def cards_of_today(cal, today, found):
    """The first page of the day chooses the cards, and all your devices show the same ones."""

    def choose(state):
        hidden = {id_: until for id_, until in (state.get("hidden") or {}).items() if until > str(today)}
        oldest = str(today - timedelta(days=REMEMBERED_DAYS))
        shown = {id_: day for id_, day in (state.get("shown") or {}).items() if day > oldest}
        possible = [finding for finding in found if finding["id"] not in hidden]
        is_first_look = state.get("day") != str(today)
        picks = _pick(possible, [] if is_first_look else state.get("picks") or [], shown)
        shown.update(dict.fromkeys(picks, str(today)))
        return {**state, "day": str(today), "picks": picks, "hidden": hidden, "shown": shown}

    by_id = {finding["id"]: finding for finding in found}
    return [by_id[id_] for id_ in change_state(cal, choose)["picks"]]


def _pick(possible, already, shown):
    """What is picked already stays. Then come the findings that you did not see for the longest time. Two cards are
    about the same topic only when no other topic is left."""
    topics = {finding["id"]: finding["topic"] for finding in possible}
    picks = [id_ for id_ in already if id_ in topics]
    longest_unseen_first = sorted(topics, key=lambda id_: shown.get(id_, ""))
    for new_topics_only in (True, False):
        for id_ in longest_unseen_first:
            is_new_topic = topics[id_] not in {topics[pick] for pick in picks}
            if len(picks) < CARDS and id_ not in picks and (is_new_topic or not new_topics_only):
                picks.append(id_)
    return picks


def hide(cal, finding_id, on=True):
    """This finding does not come back for four weeks. on=False: it can come back at once."""
    until = str(cal.now().date() + timedelta(days=HIDDEN_DAYS))

    def change(state):
        hidden = {id_: day for id_, day in (state.get("hidden") or {}).items() if id_ != finding_id}
        if on and len(hidden) < MOST_HIDDEN:
            hidden[finding_id] = until
        return {**state, "hidden": hidden}

    change_state(cal, change)
    return {"until": until}


def answered(cal, proposal_id):
    """You answered a proposal. When it came from a card and you refused all of it, the finding goes away as with
    `hide`."""
    proposal = cal.store.get("proposal", proposal_id)
    if not proposal or proposal["state"] != "closed" or not proposal["lines"]:
        return
    card = (proposal["scope"] or {}).get("card")
    if card and all(line["state"] == "refused" for line in proposal["lines"]):
        hide(cal, card)

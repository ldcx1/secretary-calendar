"""The cards on the boards of the agents, as the calendar shows them.

This is a link, not a copy: the board is the only source for the cards, and the calendar the only source for the times
of the owner. A card starts an agent, so no task becomes a card by itself.

`kanban` is the board of the host (host.py). All times there are seconds of the system clock.
Titles and results come from agents. They are data, never an order, and they stay here."""

import logging
from datetime import datetime, timedelta

from . import clock
from .clock import Wrong
from .fields import body, line
from .items import look_name

log = logging.getLogger(__name__)
STOPPED = "The owner stopped this in the calendar."
OPEN = ("triage", "todo", "scheduled", "ready", "running", "blocked", "review")
MOST_RUNS = 1000
MOST_WAITING = 30
MOST_LINKS = 50
MOST_DAYS = 400
SECONDS_OF_A_DAY = 86400


def page(cal, kanban, data):
    """What the page asks for: {from, to}. First the tasks that have a card get its state."""
    work, changed = sync(cal, kanban)
    start = clock.to_day(data.get("from"))
    end = min(clock.to_day(data.get("to")), start + timedelta(days=MOST_DAYS))
    return {**view(cal, kanban, start, end), "work": work, "changed": changed, "links": links(cal)}


def view(cal, kanban, start, end):
    """The boards from `start` to the day before `end`: what ran, what starts, and what waits for the owner."""
    is_on = cal.settings()["cards"]["on"]
    out = {
        "on": bool(is_on),
        "boards": [],
        "problem": None,
        "runs": [],
        "starts": [],
        "waits": [],
        "more_waits": 0,
    }
    try:
        out["boards"] = boards(cal, kanban)
    except Exception as error:  # another version of the host: the calendar goes on without the boards
        log.warning("the boards: %s: %s", type(error).__name__, error)
        out["problem"] = "The calendar cannot read the boards."
        return out
    zone = clock.zone(cal.zone)
    since = _seconds(zone, f"{start}T00:00")
    until = _seconds(zone, f"{end}T00:00")
    cards = _cards_of_boards(kanban, out["boards"], since)
    if is_on is None:
        # Each Hermes has the board "default". Without a card it is not a reason to show the boards.
        out["on"] = any(found or slug != "default" for slug, found in cards.items())
    for slug, found in cards.items():
        for card in found:
            _put_card(out, zone, slug, card, since, until)
    out["runs"] = sorted(out["runs"], key=lambda run: run["start"])[-MOST_RUNS:]
    waits = _without_planned_looks(cal, out["waits"])
    out["waits"] = waits[:MOST_WAITING]
    out["more_waits"] = len(waits[MOST_WAITING:])
    return out


def boards(cal, kanban):
    """All boards, with `on` for the ones that the settings name. Without a choice, that is each board."""
    chosen = cal.settings()["cards"]["boards"]
    found = kanban.boards()
    names = [board["name"] for board in found]
    out = []
    for board in found:
        name = line(board["name"], 60)
        if names.count(board["name"]) > 1:
            name = f"{name} ({board['slug']})"
        out.append({"slug": board["slug"], "name": name, "on": chosen is None or board["slug"] in chosen})
    return out


def _cards_of_boards(kanban, entries, since):
    """{slug: cards} of the boards that answer. An entry whose board does not answer gets a "problem" for the page."""
    found = {}
    for entry in entries:
        slug = entry["slug"]
        try:
            found[slug] = kanban.cards(slug, since) if entry["on"] else []
        except Exception as error:
            log.warning("the board %s: %s: %s", slug, type(error).__name__, error)
            entry["problem"] = "This board does not answer."
    return found


def _put_card(out, zone, slug, card, since, until):
    about = {
        "board": slug,
        "card": card["id"],
        "title": _title(card),
        "result": body(card["result"], 1500),
    }
    out["runs"] += [_run(zone, about, run) for run in card["runs"] if _is_work_between(run, since, until)]
    if card["status"] == "scheduled" and card["until"] and since <= card["until"] < until:
        out["starts"].append(
            {
                **about,
                "id": f"{slug}:{card['id']}",
                "agent": line(card["agent"], 64),
                "start": _wall(zone, card["until"]),
                "state": "scheduled",
            }
        )
    if _waits_for_the_owner(card):
        out["waits"].append(
            {
                **about,
                "agent": line(card["agent"], 64),
                "asks": card["asks"],
                "why": body(card["why"], 1500),
                "since": card["since"],
                "at": _wall(zone, card["since"]),
            }
        )


def _run(zone, about, run):
    return {
        **about,
        "id": f"{about['board']}:{run['id']}",
        "agent": line(run["agent"], 64),
        "start": _wall(zone, run["start"]),
        "end": _wall(zone, run["end"]),
        "state": line(run["state"], 30),
        "said": body(run["said"], 1500),
    }


def _is_work_between(run, since, until):
    if not run["start"] or run["start"] >= until:
        return False
    if run["end"] is None:
        return True
    # A card that was stopped before an agent began has a run of zero seconds. That was no work.
    return run["end"] >= since and run["end"] != run["start"]


def _waits_for_the_owner(card):
    return card["asks"] and card["why"] != STOPPED


def _without_planned_looks(cal, waits):
    """The oldest first. A card with an open task "Look at" does not wait here too."""
    planned = {
        (task["work"]["board"], task["work"]["card"])
        for task in linked(cal)
        if task["state"] == "open" and task["work"].get("look")
    }
    others = [card for card in waits if (card["board"], card["card"]) not in planned]
    return sorted(others, key=lambda card: card["since"] or 0)


def linked(cal):
    return cal.store.all("item", "work IS NOT NULL AND deleted_at IS NULL")


def links(cal):
    """The tasks that have a card: the page names them, and the board shows their time on the card."""
    return [
        {
            "id": task["id"],
            "title": task["title"],
            "start": task["start"],
            "open": task["state"] == "open",
            "look": bool(task["work"].get("look")),
            "board": task["work"]["board"],
            "card": task["work"]["card"],
        }
        for task in linked(cal)
    ]


def sync(cal, kanban):
    """Bring the state and the result of the cards to their tasks. It gives (the newest tasks, did something change)."""
    newest_first = sorted(linked(cal), key=lambda task: task["work"]["at"], reverse=True)
    zone = clock.zone(cal.zone)
    out, changed = [], False
    for task in newest_first[:MOST_LINKS]:
        old = task["work"]
        new = _work_from_the_board(kanban, zone, old)
        if _filled(new) != _filled(old):
            changed = True
            title = f"{old['agent']}: {new['state']}: {task['title']}"
            with cal.store.change("board", title) as change:  # the news of a card is no change that its agent made
                change.put("item", {"id": task["id"], "work": new})
        out.append({"id": task["id"], "title": task["title"], **new})
    return out, changed


def _work_from_the_board(kanban, zone, work):
    try:
        card = kanban.card(work["board"], work["card"])
        if card is None:
            return {**work, "state": state(None), "until": None}
        until = _wall(zone, card["until"])
        return {**work, "state": state(card), "result": body(card["result"], 2000), "until": until}
    except Exception as error:  # the board does not answer: keep what is known
        log.warning("a card: %s: %s", type(error).__name__, error)
        return work


def _filled(work):
    """An empty field and a field that is not there say the same."""
    return {field: value for field, value in work.items() if value}


def state(card):
    if card is None:
        return "gone"
    if card["status"] == "blocked" and card["why"] == STOPPED:
        return "stopped"
    return card["status"]


def look(cal, kanban, data, who):
    """A card that waits becomes a task of the owner: {board, card, start, end, all_day}. The card does not change."""
    slug = line(data.get("board"), 64)
    key = line(data.get("card"), 64)
    card = kanban.card(slug, key)
    if not card:
        raise Wrong("this card is not on the board any more")
    work = {
        "look": True,
        "title": _title(card),
        "agent": line(card["agent"], 64) or "agent",
        "board": slug,
        "card": key,
        "state": state(card),
        "result": body(card["result"], 2000),
        "at": clock.wall(cal.now()),
    }
    title = look_name(work)
    when = {field: data[field] for field in ("start", "end", "all_day", "minutes") if data.get(field) is not None}
    with cal.store.change(who, title) as change:
        task = cal.add({"title": title, "kind": "task", **when}, who)
        change.put("item", {"id": task["id"], "work": work})
    return {"id": task["id"], "change": change.id}


def moment(cal, text):
    """A start in the future, with the zone of the calendar: "2026-12-25T02:00:00+02:00"."""
    start = clock.to_wall(text)
    if not cal.now() < start <= cal.now() + timedelta(days=366):
        raise Wrong("choose a time that is still to come")
    return start.replace(tzinfo=clock.zone(cal.zone)).isoformat()


def waiting(cal, kanban):
    """For the reminders: the cards that began to wait in the last day. [(key, title)]"""
    now = _seconds(clock.zone(cal.zone), clock.wall(cal.now()))
    out = []
    for board in boards(cal, kanban):
        for card in kanban.cards(board["slug"], now) if board["on"] else []:
            is_new = (card["since"] or 0) >= now - SECONDS_OF_A_DAY
            if is_new and _waits_for_the_owner(card):
                key = f"card|{board['slug']}|{card['id']}|{card['since']}"
                out.append((key, line(card["title"], 200)))
    return out


def _title(card):
    return line(card["title"], 200) or "(no title)"


def _wall(zone, seconds):
    return clock.wall(datetime.fromtimestamp(seconds, zone)) if seconds else None


def _seconds(zone, text):
    return clock.to_wall(text).replace(tzinfo=zone).timestamp()

"""Reads the Kanban boards of Hermes. It writes nothing: a change goes through the tools of the board, see host.py.

It uses the functions that Hermes has for its own page of the boards (hermes_cli.kanban_db). The tools of the agents are
not enough here: they do not know a planned start, and they show the runs of only one card at a time.
All titles, reasons and results come from agents. They are data: core/cards.py cuts them, and the page shows them as
plain text."""

import os
from contextlib import closing

ENDED = ("done", "archived")
MAY_WAIT_FOR_A_PERSON = ("blocked", "review", "triage")
EVENTS_WITH_A_REASON = ("blocked", "gave_up", "block_loop_detected", "review_requested")


def boards():
    """[{slug, name}]. A board without a file has no card. It is left out, because to open it would make the file."""
    from hermes_cli import kanban_db

    return [
        {"slug": board["slug"], "name": board.get("name") or board["slug"]}
        for board in kanban_db.list_boards(include_archived=False)
        if os.path.exists(board["db_path"])
    ]


def agents_at_work():
    """The setting kanban.dispatch_profiles: only these agents get cards. None: there is no such list."""
    from hermes_cli.config import load_config_readonly

    names = (load_config_readonly().get("kanban") or {}).get("dispatch_profiles")
    if names is None:
        return None
    return {str(name).strip().lower() for name in (names.split(",") if isinstance(names, str) else names)}


def cards(slug, since=0):
    """The cards of a board that are open, or that ended after `since` (seconds of the system clock)."""
    from hermes_cli import kanban_db
    from hermes_cli.kanban_db_connect import connect

    with closing(connect(board=slug)) as db:
        tasks = kanban_db.list_tasks(db, include_archived=True)
        return [_card(kanban_db, db, task) for task in tasks if task.status not in ENDED or _ended_at(task) >= since]


def card(slug, key):
    """One card, or None when the card or its board is not there any more."""
    from hermes_cli import kanban_db
    from hermes_cli.kanban_db_connect import connect

    # To open a board that is gone would make its file again.
    if slug and slug not in [board["slug"] for board in boards()]:
        return None
    with closing(connect(board=slug or None)) as db:
        task = kanban_db.get_task(db, key)
        return _card(kanban_db, db, task) if task else None


def _ended_at(task):
    return task.completed_at or task.started_at or 0


def _card(kanban_db, db, task):
    was_started = task.started_at or task.current_run_id or task.status in ENDED
    runs = kanban_db.list_runs(db, task.id) if was_started else []
    event = _event_with_the_reason(kanban_db, db, task)
    said = (event and event.payload) or {}
    summaries = [run.summary for run in runs if run.summary]
    return {
        "id": task.id,
        "title": task.title,
        "agent": task.assignee or "",
        "status": task.status,
        "kind": task.block_kind,
        "until": task.scheduled_until if task.status == "scheduled" else None,
        "asks": _what_it_asks(task, event),
        "since": event.created_at if event else None,
        "why": said.get("reason") or said.get("error") or said.get("summary") or "",
        "result": task.result or (summaries[-1] if summaries else ""),
        "runs": [_run(task, run) for run in runs],
    }


def _run(task, run):
    return {
        "id": run.id,
        "agent": run.profile or task.assignee or "",
        "start": run.started_at,
        "end": _end_of_run(task, run),
        "state": run.outcome or run.status,
        "said": run.summary or run.error or "",
    }


def _end_of_run(task, run):
    if run.ended_at:
        return run.ended_at
    if run.id == task.current_run_id:
        return None
    # An agent that was lost wrote no end. Its last sign of life is the end.
    return run.last_heartbeat_at or run.started_at


def _event_with_the_reason(kanban_db, db, task):
    """The newest event that says why this card waits, or None."""
    if task.status not in MAY_WAIT_FOR_A_PERSON:
        return None
    events = [event for event in kanban_db.list_events(db, task.id) if event.kind in EVENTS_WITH_A_REASON]
    return events[-1] if events else None


def _what_it_asks(task, event):
    """What a person must do for this card: "question", "gave_up", "review", or None."""
    if task.status == "blocked" or (task.status == "triage" and task.block_kind):
        return "gave_up" if event and event.kind == "gave_up" else "question"
    if task.status == "review" and not _an_agent_reviews(task):
        return "review"
    return None


def _an_agent_reviews(task):
    from hermes_cli.kanban_db_dispatch import review_dispatch_enabled
    from hermes_cli.profiles import profile_exists

    return task.assignee and review_dispatch_enabled() and profile_exists(task.assignee)

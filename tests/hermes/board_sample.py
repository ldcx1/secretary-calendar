"""The board of the sample (tests/board.py) on the real Kanban board of a test Hermes: "run.sh board". Never run it on a
board that you use: it writes the hours of the runs into the file of the board, because no tool can make a run of
yesterday."""

import os
import pathlib
import sys
import time

sys.path[:0] = [str(pathlib.Path(__file__).resolve().parents[2]), "/opt/hermes"]
from hermes_cli import kanban_db as kb  # noqa: E402
from hermes_cli import kanban_db_dispatch as dispatch  # noqa: E402
from hermes_cli.kanban_db_connect import connect  # noqa: E402

from core import clock  # noqa: E402
from tests import board  # noqa: E402

A_WEEK = 7 * 86400
FAILURES_OF_A_CARD_THAT_WAS_GIVEN_UP = 9


class RealBoard(board.Board):
    def make(self, slug, name=None):
        if slug != "default":
            kb.create_board(slug, name=name)

    def put(
        self,
        slug,
        title,
        agent="writer",
        status="ready",
        runs=(),
        result="",
        why="",
        asks=None,
        since=None,
        until=None,
    ):
        db = connect(board=slug)
        key = kb.create_task(
            db,
            title=title,
            # Hermes gives a review to the agent of the card. Without such an agent it waits for a person.
            assignee="editor" if status == "review" else agent,
            created_by="sample",
            board=slug,
            initial_status="blocked" if status == "scheduled" else "running",
        )
        if status == "scheduled":
            kb.unblock_task(db, key)
            kb.schedule_task(db, key, until=clock.to_wall(until).replace(tzinfo=clock.zone(self.zone)).isoformat())
        for start, end, state in runs:
            run = kb.claim_task(db, key, ttl_seconds=A_WEEK, claimer="sample:1").current_run_id
            end_run(db, key, run, state, result, why)
            with db:
                self.write_the_hours(db, key, run, start, end)
        db.close()
        return key

    def write_the_hours(self, db, key, run, start, end):
        start, end = self.at(start), end and self.at(end)
        db.execute("UPDATE task_runs SET started_at = ?, ended_at = ? WHERE id = ?", (start, end, run))
        db.execute("UPDATE task_events SET created_at = ? WHERE task_id = ?", (end or start, key))
        db.execute("UPDATE tasks SET started_at = ? WHERE id = ?", (start, key))
        db.execute("UPDATE tasks SET completed_at = ? WHERE id = ? AND completed_at IS NOT NULL", (end, key))
        # Hermes starts a card again when its worker does not answer, or when it has failures left.
        db.execute(
            "UPDATE tasks SET last_heartbeat_at = CASE status WHEN 'running' THEN ? END, "
            "consecutive_failures = CASE status WHEN 'blocked' THEN ? ELSE 0 END WHERE id = ?",
            (time.time() + A_WEEK, FAILURES_OF_A_CARD_THAT_WAS_GIVEN_UP, key),
        )


def end_run(db, key, run, state, result, why):
    if state == "completed":
        kb.complete_task(db, key, summary=result, expected_run_id=run)
    elif state == "blocked":
        kb.block_task(db, key, reason=why, kind="needs_input", expected_run_id=run)
    elif state == "gave_up":
        dispatch._record_task_failure(
            db, key, why, outcome="gave_up", release_claim=True, end_run=True, failure_limit=1
        )
    elif state == "review_requested":
        kb.request_review(db, key, summary=why, expected_run_id=run)


if __name__ == "__main__":
    if any(seen["slug"] == "books" for seen in kb.list_boards()):
        raise SystemExit("The board has the sample already.")
    board.fill(RealBoard(os.environ.get("CALENDAR_ZONE") or "UTC"))
    print("The board has its cards.")

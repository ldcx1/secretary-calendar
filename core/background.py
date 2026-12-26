"""The work that nobody asks for: the reminders, the copy in Google, and the end of orders that lost their program.

Several programs can have the same data open: Hermes starts one more for another agent, and a server can run beside
Hermes. Each work runs in only one of them. The first one takes its place, and the others wait until it is free."""

import logging
import pathlib
import sqlite3
import threading
from contextlib import closing

from .tables import refuse_links

log = logging.getLogger(__name__)
SECONDS_TO_LOOK_AGAIN = 60
SECONDS_TO_STOP = 2


def start(name, work, open_calendar, *args):
    """Run `work(stop, open_calendar, *args)` in a thread, as soon as no other program does it.

    A second start in this program replaces the first: Hermes loads this code again after an update of the plugin. So
    the old thread is found by its name. A variable of this module would be empty then."""
    title = f"secretary-calendar-{name}"
    for thread in threading.enumerate():
        if thread.name == title and hasattr(thread, "stop"):
            thread.stop.set()
            thread.join(SECONDS_TO_STOP)
    stop = threading.Event()
    in_turn = (stop, name, work, open_calendar, *args)
    thread = threading.Thread(target=_run_alone, args=in_turn, name=title, daemon=True)
    thread.stop = stop
    thread.start()
    return thread


def _run_alone(stop, name, work, open_calendar, *args):
    while not (place := _take_place(name, open_calendar)):
        if stop.wait(SECONDS_TO_LOOK_AGAIN):
            return
    with closing(place):
        work(stop, open_calendar, *args)


def _take_place(name, open_calendar):
    """None: another program has it. The lock of SQLite works on each system, and it ends with its program."""
    place = None
    try:
        path = pathlib.Path(open_calendar().store.path).parent / f"{name}.lock"
        refuse_links(path)
        place = sqlite3.connect(path, timeout=0, isolation_level=None)
        place.execute("PRAGMA journal_mode = MEMORY")  # no file beside the lock
        place.execute("BEGIN EXCLUSIVE")
    except Exception as error:
        if getattr(error, "sqlite_errorcode", None) != sqlite3.SQLITE_BUSY:
            log.warning("the work %r waits: %s: %s", name, type(error).__name__, error)
        if place:
            place.close()
        return None
    return place

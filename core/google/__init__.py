"""A copy of the calendar in a Google calendar of its own, so that a phone shows it when this machine is off.

data.db is the only source. Each block (one day of a repeat is one block) is one plain event in Google. A round first
takes what changed in Google, then sends what changed here: read round.py first. Here is what the rest of the program
calls. The command line is in __main__.py."""

import logging
import pathlib
from datetime import UTC, datetime

from .. import background, clock
from ..clock import Wrong
from .door import Door, Problem, key_path
from .memory import Busy, Memory
from .round import Copy

log = logging.getLogger(__name__)
SECONDS_BETWEEN_ROUNDS = 60
MOST_OTHERS_SHOWN = 5
ANSWERS = {"deleted": ("again", "deleted"), "gone": ("new",)}  # for each reason why the copy waits


def once(cal, door=None):
    """One round, with the result in the state. False: the copy is off."""
    if not cal.settings()["google"]["on"]:
        return False
    copy = Copy(cal, door or Door(_key_path_of(cal)))
    try:
        with cal.store.open():
            copy.round()
    except Busy:
        raise
    except Problem as problem:
        _save_error(copy, str(problem))
        raise
    except Exception as error:
        _save_error(copy, f"A fault in the program: {type(error).__name__}")
        raise
    return True


def _save_error(copy, text):
    copy.memory.put(error={"at": clock.stamp(), "text": text})


def _key_path_of(cal):
    return key_path(pathlib.Path(cal.store.path).parent)


def state(cal):
    """For the settings and for the command `status`. There is no key and no address in it."""
    memory = Memory(cal.store)
    values = {name: memory.get(name) for name in ("last_ok", "count", "refused", "error", "paused")}
    others = list((memory.get("others") or {}).values())
    return {
        **values,
        "age": _seconds_since(values["last_ok"]) if values["last_ok"] else None,
        "others": others[:MOST_OTHERS_SHOWN],
        "more_others": len(others[MOST_OTHERS_SHOWN:]),
        "made": bool(memory.get("calendar")),
    }


def _seconds_since(stamp):
    moment = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    return int((datetime.now(UTC) - moment).total_seconds())


def answer(cal, text):
    """What the owner says when the copy waits: send them again, they were deleted, make a new calendar."""
    memory = Memory(cal.store)
    paused = memory.get("paused") or {}
    if text not in ANSWERS.get(paused.get("why"), ()):
        raise Wrong("this is not a question now")
    memory.put(answer=text, paused=None)


def notice(cal):
    """A reminder when the copy waits for an answer: (key, text) or None."""
    if not cal.settings()["google"]["on"]:
        return None
    paused = Memory(cal.store).get("paused")
    if not paused:
        return None
    return f"google|{paused['at']}", "The copy in Google waits for your answer. Look in the settings"


def start(open_calendar):
    """The loop. It does nothing without a key."""
    return background.start("google", loop, open_calendar)


def loop(stop, open_calendar):
    while not stop.wait(SECONDS_BETWEEN_ROUNDS):
        try:
            cal = open_calendar()
            if cal.settings()["google"]["on"] and _key_path_of(cal).exists():
                once(cal)
        except Problem as problem:
            log.info("the copy in Google: %s", problem)
        except Exception as error:
            log.warning("the copy in Google had an error: %s", type(error).__name__)

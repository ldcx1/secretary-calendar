"""The calendar of the demo: the real core/ with the invented sample, in the memory of the browser.

worker.js calls start() one time, and answer() for each request of the page."""

import json
import traceback
import urllib.parse

from core import api, clock, sample
from core.calendar import Calendar
from core.clock import Wrong

NEEDS_A_SERVER = {
    ("PUT", "/feed"): "The demo has no server, so another program cannot read it",
    ("POST", "/keys"): "The demo has no server, so another program cannot use it",
    ("POST", "/google"): "The demo sends nothing to Google",
    ("POST", "/reminders"): "The demo sends no messages",
}

calendar = None


def start(zone, hours):
    global calendar
    calendar = _empty_calendar(zone)
    calendar.set_settings({"clock": hours}, "sample")
    sample.fill(calendar)
    _add_example_of_an_agent()


def _empty_calendar(zone):
    new = Calendar("data.db", zone=_known(zone))
    with new.store.open() as db:
        # With WAL, each request that opens the file takes 100 kB of the memory and never gives them back.
        db.execute("PRAGMA journal_mode = DELETE")
    return new


def _add_example_of_an_agent():
    proposal = sample.proposal(calendar)
    with calendar.store.change("sample", "Example") as change:
        change.put("proposal", {**proposal, "title": "Example: a proposal from Hermes"})


def _known(zone):
    try:
        clock.zone(zone)
    except Wrong:
        return "UTC"
    return zone


def answer(method, address, body):
    """The answer as JSON: {"data": ...} or {"error": "words for the person"}, the same words as in core/serve.py."""
    try:
        return json.dumps({"data": _answer(method, address, json.loads(body))})
    except Wrong as error:
        return json.dumps({"error": str(error)})
    except LookupError:
        return json.dumps({"error": "this does not exist"})
    except (ValueError, RecursionError):
        return json.dumps({"error": "this is not valid"})
    except Exception:
        traceback.print_exc()
        return json.dumps({"error": "The demo has a fault of its own"})


def _answer(method, address, body):
    path, _, query = address.partition("?")
    if path == "/login":
        return {"needed": False}
    if (method, path) in NEEDS_A_SERVER:
        raise Wrong(NEEDS_A_SERVER[method, path])
    if path == "/settings" and body.get("layers"):
        raise Wrong("The demo asks no other address")
    return api.call(calendar, method, path, dict(urllib.parse.parse_qsl(query)), body)

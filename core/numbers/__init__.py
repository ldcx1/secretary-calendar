"""The page "Numbers": today and this week, what stands out, where the time went, and a look back at a week."""

from .. import clock
from ..fields import line
from .behind import rows_behind
from .buttons import find_time, press
from .cards import answered, change_state, hide
from .facts import Facts
from .look_back import look_back
from .page import page

__all__ = ["Facts", "answered", "call", "page"]


def call(cal, method, key, query, body, who):
    """The addresses below /numbers/ (api.py)."""
    match method, key:
        case "GET", "page":
            return page(cal)
        case "GET", "behind":
            return rows_behind(Facts(cal), query)
        case "GET", "week":
            return look_back(Facts(cal), query.get("day"))
        case "POST", "use":
            return press(cal, str(body.get("id")), who)
        case "POST", "time":
            return find_time(cal, str(body.get("id")), who)
        case "POST", "hide":
            return hide(cal, line(body.get("id"), 120), body.get("on", True))
        case "POST", "seen":
            week = str(clock.to_day(body.get("week")))
            change_state(cal, lambda state: {**state, "seen": week})
            return {}
    raise LookupError(key)

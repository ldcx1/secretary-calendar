"""The interface of the calendar: call(calendar, method, path, query, body, who, right) gives the answer as a dict.

It is the same for the plugin and for the small web server. Wrong input stops with Wrong (the text is for the person),
an unknown path with LookupError, and a key that may not do this with Refused. ../API.md describes each address."""

import hmac
import json
import os
import secrets
from datetime import date
from itertools import chain

from . import (
    clock,
    google,
    ics,
    importer,
    keys,
    layers,
    net,
    numbers,
    planner,
    propose,
    quick,
    quick_places,
    remind,
    rights,
    talk,
    tools,
)
from .clock import Wrong
from .many import change_many

API_VERSION = 1  # A new address or a new field does not change it. A change that breaks a program does.
SIMPLE = ("folder", "list", "section", "place", "filter")
# What a key does not see: the other settings say where the reminders go, which calendars it reads, and more.
SETTINGS_FOR_A_KEY = ("zone", "first_day", "clock", "day_start", "day_end", "length", "lengths", "gap")


def call(cal, method, path, query=None, body=None, who="you", right=rights.PERSON):
    parts = [part for part in path.split("/") if part]
    rights.check_address(right, method, parts)
    is_person = right == rights.PERSON
    with cal.store.open():
        answer = _answer(cal, method, parts, query or {}, body if isinstance(body, dict) else {}, who, is_person)
    return answer if is_person else _without_cards(answer)


def _answer(cal, method, parts, query, body, who, is_person):  # noqa: C901, PLR0915 - a case for each address
    match method, *parts:
        case "GET", "start":
            return _start(cal, is_person)
        case "GET", "range":
            return _range(cal, query)
        case "GET", "year":
            return _year(cal, query.get("year") or cal.now().year, query.get("month") or 1)
        case "GET", "special":
            return {"cards": cal.specials()}
        case "POST", "special":
            return cal.look_special(body)
        case "GET", "quick":
            return _quick(cal, query.get("text", ""), query.get("off", ""))
        case "POST", "tasks":
            return {"tasks": cal.tasks(body.get("query"))}
        case "GET", "changes":
            return {"changes": cal.store.changes_for_the_page(60)}
        case "POST", "undo":
            return {"undone": cal.undo(int(body.get("id") or 0), who)}
        case "GET", "google":
            return google.state(cal)
        case "POST", "google":
            google.answer(cal, body.get("answer"))
            return google.state(cal)
        case "GET", "reminders":
            return remind.state(cal)
        case "POST", "reminders":
            remind.test(cal)
            return remind.state(cal)
        case "PUT", "settings":
            return cal.set_settings(body, who)

        case "POST", "item":
            return _changed(cal, item=cal.add(body, who))
        case "GET", "item", key:
            if not is_person:
                cal.present_item(key)  # the bin is only for the person
            return cal.item(key, query.get("day"))
        case "PATCH", "item", key:
            new = cal.in_zone_of(key, body.get("set") or {})
            return _changed(cal, item=cal.change(key, new, who, body.get("key"), body.get("scope", "one")))
        case "POST", "item", key, "state":
            return _changed(cal, below=cal.set_state(key, body.get("state"), who, body.get("key")))
        case "POST", "item", key, "step":
            cal.tick(key, body.get("step"), body.get("done"), who, body.get("key"))
            return _changed(cal)
        case "POST", "item", key, "remove":
            cal.remove(key, who, body.get("key"), body.get("scope", "all"))
            return _changed(cal)
        case "POST", "item", key, "restore":
            cal.restore(key, who)
            return _changed(cal)
        case "POST", "item", key, "copy":
            return _changed(cal, item=cal.copy(key, who, body.get("start")))
        case "POST", "many":
            count = change_many(cal, body.get("items") or [], body.get("do"), body.get("value"), who)
            return _changed(cal, count=count)
        case "POST", "order":
            cal.order(body.get("ids") or [], who)
            return _changed(cal)
        case "GET", "bin":
            return {"items": cal.bin()}
        case "POST", "bin":
            cal.empty_bin(who)
            return {}

        case "GET", "habits":
            return {"habits": _habit_cards(cal)}
        case "PUT", "habit":
            return _changed(cal, habit=cal.put_habit(body, who))
        case "POST", "habit", key, "remove":
            cal.drop_habit(key, who)
            return _changed(cal)
        case "POST", "habit", key, "day":
            new = {name: body[name] for name in ("start", "end", "state", "day") if name in body}
            return _changed(cal, key=cal.set_occurrence(key, body.get("key") or "new", new, who))

        case "GET", "places":
            return cal.planned_places()
        case "PUT", "places":
            if body.get("always"):
                return _changed(cal, instead_of=cal.be_always_at(body, who))
            if "place" in body:
                return _changed(cal, stay=cal.be_at(body, who))
            cal.set_places(body.get("days") or [], body.get("parts"), who)
            return _changed(cal)
        case "GET", "places", "words":
            return quick_places.read(query.get("text", ""), cal.now(), cal.store.all("place"))
        case "PUT", "stay":
            return _changed(cal, stay=cal.put_stay(body, who))
        case "GET", "stay", key:
            return cal.stay(key)
        case "POST", "stay", key, "skip":
            return _changed(cal, count=cal.skip_in_stay(key, str(body.get("habit")), who))
        case "POST", "stay", key, "always":
            return _changed(cal, instead_of=cal.make_always(key, who))
        case "POST", "stay", key, "remove":
            cal.drop_stay(key, who)
            return _changed(cal)
        case "GET", "week":
            day = query.get("day") or _today(cal)
            return {"days": cal.week(day), "later": cal.later_weeks(day)}
        case "PUT", "week":
            since = body.get("since") or _today(cal)
            return _changed(cal, instead_of=cal.set_week(body.get("days"), since, who, body.get("clear")))

        case "PUT", "simple", table if table in SIMPLE:
            return _changed(cal, row=cal.put_simple(table, body, who))
        case "POST", "simple", table, "remove" if table in SIMPLE:
            cal.drop_simple(table, body.get("id"), who)
            return _changed(cal)

        case "POST", "plan":
            return _plan(cal, body, who)
        case "GET", "proposals":
            return {"proposals": propose.open_ones(cal) if is_person else propose.states_of(cal, who)}
        case "POST", "proposals":
            return tools.run(cal, "calendar_change", body, who, may_write=False)
        case "GET", "proposals", key:
            return propose.state_of(cal, key, None if is_person else who)
        case "POST", "proposals", key:
            answer = propose.answer(cal, key, body.get("yes") or [], body.get("no") or [], who, body.get("moved"))
            numbers.answered(cal, key)
            return answer

        case "PUT", "talk":
            return talk.put(cal, body)
        case "POST", "talk", "drop":
            talk.drop(cal, body.get("about"))
            return {}

        case "POST", "focus":
            return cal.focus_start(body, who)
        case "POST", "focus", "stop":
            return cal.focus_stop(who, body.get("note"), body.get("minutes"), body.get("id"))
        case "POST", "focus", "add":
            return cal.focus_add(body, who)
        case "POST", "focus", key, "remove":
            cal.focus_drop(key, who)
            return _changed(cal)
        case _, "numbers", name:
            return numbers.call(cal, method, name, query, body, who)

        case "POST", "import", "look":
            found = importer.look(cal, _text_of_file(body))
            return {name: value for name, value in found.items() if name != "rows"}
        case "POST", "import", "run":
            return importer.run(cal, _text_of_file(body), who)
        case "GET", "feed":
            return {"secret": cal.store.setting("feed_secret"), **_address_of_the_feed()}
        case "PUT", "feed":
            return {"secret": _new_secret(cal, bool(body.get("on"))), **_address_of_the_feed()}
        case "GET", "keys":
            return {"keys": keys.all_keys(cal)}
        case "POST", "keys":
            return keys.make(cal, body.get("name"), body.get("right"))
        case "POST", "keys", key, "remove":
            keys.remove(cal, key)
            return {}
    raise LookupError(parts)


def _without_cards(answer):
    """What an agent wrote on the card of a task is for the person. A key sees the title of the task, as over MCP."""
    if isinstance(answer, dict):
        return {name: _without_cards(value) for name, value in answer.items() if name != "work"}
    if isinstance(answer, list):
        return [_without_cards(value) for value in answer]
    return answer


def _changed(cal, **answer):
    """The answer after a change, with the id of the change: the page offers to undo it."""
    return {**answer, "change": cal.store.last_change()}


def _start(cal, is_person):
    data = {"api": API_VERSION, **cal.start()}
    if is_person:
        return {**data, "google_waits": bool(google.notice(cal))}
    del data["folder"]
    return {**data, "settings": {name: data["settings"][name] for name in SETTINGS_FOR_A_KEY}}


def _today(cal):
    return str(cal.now().date())


def _range(cal, query):
    if not query.get("from") or not query.get("to"):
        raise Wrong("two days are needed, for example ?from=2026-12-21&to=2026-12-28")
    data = cal.range(query["from"], query["to"])
    if cal.settings()["show"]["layers"]:
        found, problems = layers.blocks(cal, clock.to_day(data["start"]), clock.to_day(data["end"]))
        data["blocks"] += found
        data["layer_problems"] = problems
    data["blocks"].sort(key=lambda block: block["start"])
    return data


def _quick(cal, text, off):
    return quick.read(text, cal.now(), cal.store.all("list"), [words for words in off.split("|") if words])


def _habit_cards(cal):
    today = cal.now().date()
    habits = cal.store.all("habit", "deleted_at IS NULL", order="archived, ord")
    return [cal.habit_card(habit, today) for habit in habits]


def _plan(cal, body, who):
    found = planner.plan(
        cal,
        body.get("from"),
        body.get("to"),
        habits=body.get("habits", True),
        dated=body.get("dated", True),
        ids=body.get("ids") or (),
        fill=body.get("fill", False),
    )
    missed = found["missed"]
    lines = [propose.check(cal, line) for line in found["lines"]]
    if not lines:
        return {"proposal": None, "missed": missed}
    title = body.get("title") or "Plan"
    return {"proposal": propose.store_plan(cal, title, lines, who, missed=missed), "missed": missed}


def _text_of_file(body):
    text = body.get("text")
    if not isinstance(text, str) or not text:
        raise Wrong("choose a file")
    return text


def _year(cal, year, month):
    """How much is on each day of twelve months, with the place of the day."""
    if not str(year).isdecimal() or not 1970 <= int(year) <= 2199:
        raise Wrong("this year is not possible")
    if not str(month).isdecimal() or not 1 <= int(month) <= 12:
        raise Wrong("this month is not possible")
    number = int(year)
    start = date(number, int(month), 1)
    end = date(number + 1, int(month), 1)
    count = {}
    for block in chain(cal.each_item_block(start, end), cal.habit_blocks(start, end)):
        day = (block["start"] or block["key"])[:10]
        if block["state"] != "wont" and str(start) <= day < str(end):
            count[day] = count.get(day, 0) + 1
    return {
        "year": number,
        "first": str(start),
        "count": count,
        "places": cal.places(start, end),
        "stays": cal.stays_in_view(start, end),
        "today": _today(cal),
    }


def _new_secret(cal, on):
    """The secret part of the address of the feed. A new one makes the old address useless."""
    secret = secrets.token_urlsafe(32) if on else None
    # Not in the list of changes: undo must not bring an old address back.
    with cal.store.open() as db:
        db.execute("INSERT OR REPLACE INTO setting (key, value) VALUES ('feed_secret', ?)", (json.dumps(secret),))
    return secret


def _address_of_the_feed():
    """Where the feed server answers, from the person who set it up: this program does not know its proxy."""
    address = os.environ.get("CALENDAR_FEED_ADDRESS", "").rstrip("/")
    if not address:
        return {"address": "", "problem": ""}
    try:
        parts = net.check(address)
    except Wrong as problem:
        return {"address": "", "problem": str(problem)}
    if parts.query or parts.fragment:
        return {"address": "", "problem": "an address of a server has no ? and no #"}
    return {"address": address, "problem": ""}


def feed(cal, secret):
    """The feed, or None when the secret is wrong or the feed is off."""
    real = cal.store.setting("feed_secret")
    if not real or not hmac.compare_digest(real.encode(), str(secret).encode()):
        return None
    return ics.feed(cal)

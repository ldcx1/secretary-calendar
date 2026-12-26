"""Layers: dates from other places that you can see and not change.

1. Each file in the folder `layers` beside the data, and in CALENDAR_LAYERS: *.ics, or *.json with
   {"name": ..., "color": ..., "dates": [{"date": "2027-08-19", "title": ...}]}.
   `start` and `end` can stand in the place of `date`.
2. Each address in the settings (http or https, iCalendar): see net.py.

The text of a layer comes from outside. It is shown as text, and no agent gets it without this warning."""

import json
import os
import pathlib
import threading
import time
from datetime import timedelta
from functools import partial

from . import clock, ics, limits, net
from .clock import Wrong
from .fields import COLORS, line

FRESH_SECONDS = 900
MOST_LETTERS = 4_000_000
MOST_DATES = 2000
answers, answers_lock = {}, threading.Lock()  # {(url, private): (loaded at, text, error)}
too_slow = {}  # {name of a layer: when it was tried}


def blocks(cal, start, end):
    """The blocks of all layers, and what went wrong with a layer."""
    found, problems = [], []

    def add(name, color, read_dates):
        if name in too_slow and time.monotonic() - too_slow[name] <= FRESH_SECONDS:
            problems.append(f"{name}: its repeats take too long to count")
            return
        try:
            dates, left_out = read_dates()
            found.extend(_blocks_of(name, color, dates[: limits.MOST_FROM_OUTSIDE]))
            problems.extend(f"{name}: {words}" for words in _what_is_missing(dates, left_out))
        except ics.TooSlow as error:
            too_slow[name] = time.monotonic()
            problems.append(f"{name}: {error}")
        except Exception as error:  # a file from outside must never stop the calendar, whatever is in it
            problems.append(f"{name}: {type(error).__name__}")

    for path in _files(cal):
        try:
            name, color, read_dates = _open_file(path, start, end, cal)
        except (OSError, ValueError, AttributeError, RecursionError) as error:
            problems.append(f"{path.name}: {type(error).__name__}")
            continue
        add(name, color, read_dates)

    for layer in cal.settings()["layers"]:
        text, error = _load(layer["url"], bool(layer.get("private")))
        if error:
            problems.append(f"{layer['name']}: {error}")
        if text:
            add(layer["name"], layer["color"], partial(ics.events, text, start, end, cal.zone))
    return found, problems


def _what_is_missing(dates, left_out):
    if left_out:
        yield f"{left_out} of its dates cannot be read, or are too long. They are left out"
    if len(dates) > limits.MOST_FROM_OUTSIDE:
        yield f"only {limits.MOST_FROM_OUTSIDE} dates are shown, and there are more"


def _blocks_of(name, color, dates):
    return [
        {
            **date,
            "id": f"x:{name}:{number}:{date['start']}",
            "owner": None,
            "key": None,
            "kind": "layer",
            "color": color if color in COLORS else "gray",
            "state": "open",
            "layer": name,
        }
        for number, date in enumerate(dates)
    ]


def _files(cal):
    folders = [pathlib.Path(cal.store.path).parent / "layers"]
    if os.environ.get("CALENDAR_LAYERS"):
        folders.append(pathlib.Path(os.environ["CALENDAR_LAYERS"]))
    for folder in folders:
        for path in sorted(folder.glob("*")) if folder.is_dir() else []:
            if path.suffix in (".json", ".ics") and not path.name.startswith("."):
                yield path


def _open_file(path, start, end, cal):
    """The name and the colour of the layer in a file, and a function that reads its dates."""
    text = path.read_text(encoding="utf-8")[:MOST_LETTERS]
    if path.suffix == ".ics":
        return path.stem, "gray", partial(ics.events, text, start, end, cal.zone)
    data = json.loads(text)
    name = line(data.get("name"), 60) or path.stem
    return name, data.get("color", "gray"), partial(_dates, data, start, end)


def _dates(data, start, end):
    """The dates of a JSON file from start to the day before end, and the number of the ones that are left out."""
    found = []
    left_out = 0
    for entry in data.get("dates", [])[:MOST_DATES]:
        try:
            begin, finish = _times(entry)
        except (KeyError, TypeError, AttributeError, Wrong):
            left_out += 1
            continue
        if begin[:10] < str(end) and finish > str(start):
            title = line(entry.get("title"), 200) or "(no title)"
            found.append({"title": title, "start": begin, "end": finish, "all_day": len(begin) == 10})
    return found, left_out


def _times(entry):
    """Without an end, a date takes one day, or 30 minutes when it has an hour."""
    start = entry.get("start") or entry["date"]
    end = entry.get("end")
    if clock.is_day(start):
        first = clock.to_day(start)
        times = str(first), str(clock.to_day(end) if end else first + timedelta(days=1))
    else:
        begin = clock.to_wall(start)
        times = clock.wall(begin), clock.wall(clock.to_wall(end) if end else begin + timedelta(minutes=30))
    limits.check(dict(zip(("start", "end"), times, strict=True)))
    return times


def _load(url, private):
    """The text at an address, and what went wrong. Only the first time waits for the other server: later the copy
    comes at once, and a new one is asked for beside it."""
    with answers_lock:
        loaded_at, text, error = answers.get((url, private), (None, None, None))
        if loaded_at is not None and time.monotonic() - loaded_at <= FRESH_SECONDS:
            return text, error
        # Only this request asks. The others take the old copy: Hermes has few threads, and all chats share them.
        answers[url, private] = (time.monotonic(), text, error or (None if text else "no answer yet"))
    if loaded_at is None:
        return _ask(url, private, text)
    threading.Thread(target=_ask, args=(url, private, text), daemon=True).start()
    return text, error


def _ask(url, private, text):
    """An old text is better than nothing when the other server is down."""
    try:
        text = net.ask(url, private, headers={"Accept": "text/calendar"}).decode("utf-8", "replace")
        error = None
    except Wrong as problem:
        error = str(problem)
    except (OSError, ValueError) as problem:
        error = type(problem).__name__
    with answers_lock:
        answers[url, private] = (time.monotonic(), text, error)
    return text, error

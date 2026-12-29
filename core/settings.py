"""The settings, with their values at the start, and what each one may be."""

import os
import re

from . import clock, net
from .clock import MINUTES_OF_A_DAY, Wrong
from .fields import COLORS, line, number, one_of

IN_GOOGLE = ("all", "busy", "none")  # what the copy in Google has of a list
PLACES_IN_THE_FEED = ("changes", "all", "none")  # "changes": what differs from the normal week
SETTINGS = {
    "zone": "UTC",
    "first_day": 0,
    "clock": 24,
    "day_start": "08:00",
    "day_end": "22:00",
    "ask_time": True,
    "length": 30,
    "lengths": {},
    "gap": 0,
    "show": {"done": True, "habits": True, "focus": False, "places": True, "layers": True},
    "color_by": "list",
    "focus": {"work": 25, "rest": 5, "long": 15, "every": 4},
    "remind": {"event": [10], "task": [0], "habit": [0]},
    "remind_title": False,
    "matrix": {"url": "", "room": "", "private": False},
    "ntfy": {"url": "", "topic": "", "private": False},
    "layers": [],
    "boards": {},  # the Kanban board of an agent, by the name of the agent
    "cards": {"on": None, "boards": None, "remind": False, "title": False},
    "secretary": os.environ.get("CALENDAR_SECRETARY", ""),  # "" is the default agent of the host
    "send_age": False,
    "feed_places": "changes",
    "google": {
        "on": False,
        "name": "Secretary Calendar",
        "back": True,
        "list": "inbox",
        "new": "all",
        "notes": False,
        "habits": True,
        "places": False,
    },
}
FIRST_DAYS = (0, 5, 6)  # Monday, Saturday, Sunday
LONGEST = 480  # minutes
MOST_LAYERS = 20
MOST_BOARDS = 100
MATRIX_ROOM = re.compile(r"[!#][^\s/?]+")


def _zone(value):
    return str(clock.zone(value))


def _hour(value):
    clock.minutes_of(value)
    return value


def _server(value, target):
    """The address of a server that sends reminders, and the room or the topic there."""
    server = {"url": line(value["url"], 300), target: line(value[target], 255), "private": bool(value["private"])}
    if server["url"]:
        net.check(server["url"])
    return server


def _matrix(value):
    server = _server(value, "room")
    if server["room"] and not MATRIX_ROOM.fullmatch(server["room"]):
        raise Wrong("the address of a room starts with # or with !, for example #secretary:example.org")
    return server


def _layer(value):
    return {
        "name": line(value.get("name"), 60) or "Layer",
        "url": line(value.get("url"), 500),
        "color": one_of(value.get("color", "gray"), COLORS, "color"),
        "private": bool(value.get("private")),
    }


def _layers(value):
    layers = [_layer(one) for one in list(value)[:MOST_LAYERS]]
    for layer in layers:
        net.check(layer["url"])
    return layers


def _cards(value):
    """`on` None: on when there is a board. `boards` None: all boards."""
    is_on = value["on"]
    boards = value["boards"]
    if boards is not None and not isinstance(boards, list):
        raise Wrong("boards must be a list")
    return {
        "on": None if is_on is None else bool(is_on),
        "boards": None if boards is None else [line(board, 64) for board in boards[:MOST_BOARDS]],
        "remind": bool(value["remind"]),
        "title": bool(value["title"]),
    }


CHECKS = {
    "zone": _zone,
    "first_day": lambda value: one_of(value, FIRST_DAYS, "first_day"),
    "clock": lambda value: one_of(value, (24, 12), "clock"),
    "day_start": _hour,
    "day_end": _hour,
    "length": lambda value: number(value, 1, LONGEST, "length"),
    "gap": lambda value: number(value, 0, LONGEST, "gap"),
    "feed_places": lambda value: one_of(value, PLACES_IN_THE_FEED, "feed_places"),
    "color_by": lambda value: one_of(value, ("list", "priority", "tag"), "color_by"),
    "matrix": _matrix,
    "ntfy": lambda value: _server(value, "topic"),
    "layers": _layers,
    "boards": lambda value: {line(agent, 64): line(board, 64) for agent, board in value.items()},
    "cards": _cards,
    "secretary": lambda value: line(value, 64),
}
CHECKED_AS_A_WHOLE = ("matrix", "ntfy", "cards", "google")
WITH_FREE_KEYS = ("boards", "lengths")  # the keys are agents and lists


class SettingsPart:
    def settings(self):
        saved = {row["key"]: row["value"] for row in self.store.all("setting")}
        settings = {}
        for key, default in SETTINGS.items():
            if isinstance(default, dict):
                settings[key] = {**default, **saved.get(key, {})}
            else:
                settings[key] = saved.get(key, default)
        return settings

    def set_settings(self, data, who):
        settings = self.settings()
        clean = {}
        for key, value in data.items():
            if key not in SETTINGS:
                raise Wrong(f"no setting with this name: {line(key, 40)}")
            if key in CHECKED_AS_A_WHOLE:
                value = {**settings[key], **value}
            clean[key] = self._clean_setting(key, value)
        _check_day({**settings, **clean})
        with self.store.change(who, "Settings") as change:
            for key, value in clean.items():
                if isinstance(SETTINGS[key], dict) and key not in WITH_FREE_KEYS:
                    known = {part: value[part] for part in value if part in SETTINGS[key]}
                    value = {**settings[key], **known}
                change.put("setting", {"key": key, "value": value})
        return self.settings()

    def _clean_setting(self, key, value):
        if key == "lengths":
            return self._clean_lengths(value)
        if key == "google":
            return self._clean_google(value)
        if key in CHECKS:
            return CHECKS[key](value)
        if not isinstance(value, type(SETTINGS[key])):
            raise Wrong(f"wrong value for {key}")
        return value

    def _clean_lengths(self, value):
        """The usual minutes of a new task, for each list that has its own."""
        if not isinstance(value, dict):
            raise Wrong("lengths must be minutes for each list")
        known = {key: minutes for key, minutes in value.items() if self.store.get("list", key)}
        return {key: number(minutes, 1, LONGEST, "lengths") for key, minutes in known.items()}

    def _clean_google(self, value):
        chosen = value["list"]
        if not self.store.get("list", chosen):
            was_removed = chosen == self.settings()["google"]["list"]
            if not was_removed:
                raise Wrong("this list does not exist")
            chosen = "inbox"
        switches = {name: bool(value[name]) for name in ("on", "back", "notes", "habits", "places")}
        return {
            "name": line(value["name"], 80) or "Secretary Calendar",
            "list": chosen,
            "new": one_of(value["new"], IN_GOOGLE, "new"),
            **switches,
        }


def _check_day(settings):
    begin = clock.minutes_of(settings["day_start"])
    end = clock.minutes_of(settings["day_end"]) or MINUTES_OF_A_DAY  # an end of 00:00 is midnight
    if end <= begin:
        raise Wrong("your day must end after it starts")

"""The two ways to the person: a message into a Matrix room, or to an ntfy server.

A token stands in a file, never in the data: `matrix-token` and `ntfy-token` beside the data, or the files in
CALENDAR_MATRIX_TOKEN and CALENDAR_NTFY_TOKEN."""

import hashlib
import json
import os
import pathlib
import urllib.parse

from . import net

SECONDS_TO_ANSWER = 10


def ways(cal):
    """{way: its settings} for the ways that are complete in the settings, the first choice first."""
    settings = cal.settings()
    needed = {"matrix": "room", "ntfy": "topic"}
    return {way: settings[way] for way in SEND if settings[way]["url"] and settings[way][needed[way]]}


def token(cal, way):
    path = os.environ.get(f"CALENDAR_{way.upper()}_TOKEN") or pathlib.Path(cal.store.path).parent / f"{way}-token"
    try:
        return pathlib.Path(path).read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def to_matrix(cal, to, text, key):
    """Matrix makes one message of all requests with the same number. So a second try makes no second message."""
    headers = {"Content-Type": "application/json", "Authorization": f"Bearer {token(cal, 'matrix')}"}
    server = to["url"].rstrip("/") + "/_matrix/client/v3"
    room = to["room"]
    is_name = room.startswith("#")
    if is_name:
        answer = net.ask(f"{server}/directory/room/{_quoted(room)}", to["private"], headers=headers)
        room = json.loads(answer)["room_id"]
    number = hashlib.sha256(key.encode()).hexdigest()[:32]
    net.ask(
        f"{server}/rooms/{_quoted(room)}/send/m.room.message/{number}",
        to["private"],
        data=json.dumps({"msgtype": "m.text", "body": text}).encode(),
        headers=headers,
        timeout=SECONDS_TO_ANSWER,
        method="PUT",
    )
    write_notes(cal, known_room={"name": to["room"], "id": room})


def _quoted(room):
    return urllib.parse.quote(room, safe="")


def to_ntfy(cal, to, text, key):
    headers = {"Content-Type": "application/json"}
    secret = token(cal, "ntfy")
    if secret:
        headers["Authorization"] = f"Bearer {secret}"
    net.ask(
        to["url"].rstrip("/") + "/",
        to["private"],
        data=json.dumps({"topic": to["topic"], "title": "Calendar", "message": text}).encode(),
        headers=headers,
        timeout=SECONDS_TO_ANSWER,
    )


SEND = {"matrix": to_matrix, "ntfy": to_ntfy}


# What the program knows about the ways: the last result of each one, the id of the room, and a test that waits.


def write_notes(cal, **values):
    with cal.store.open() as db:
        for key, value in values.items():
            db.execute("INSERT OR REPLACE INTO remind_state (key, value) VALUES (?,?)", (key, json.dumps(value)))


def read_notes(cal):
    with cal.store.open() as db:
        return {row["key"]: json.loads(row["value"]) for row in db.execute("SELECT * FROM remind_state")}

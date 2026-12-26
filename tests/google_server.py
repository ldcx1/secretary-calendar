"""A false Google for the tests, on 127.0.0.1: calendars, events with etags, pages, syncToken, faults and the sign-in.

  python3 -m tests.google_server FOLDER STEP [STEP ...]
does the steps on the data in FOLDER, one after the other: for the tests in the browser and for the pictures.
  on                    turn on the copy in the settings
  round                 one round of the copy
  lose:12               the first 12 events are deleted in Google
  move:Title:START:END  an event has other hours in Google. START and END are like 2026-12-24T18:00:00Z"""

import copy
import http.server
import itertools
import json
import pathlib
import re
import sys
import threading
import urllib.parse

from core import google
from core.calendar import Calendar
from core.google import door

EVENTS_ON_A_PAGE = 7


def span(start, end):
    """The start and the end of an event as Google writes them: days ("2026-12-24") or moments."""
    return {
        side: {"date" if len(moment) == 10 else "dateTime": moment} for side, moment in (("start", start), ("end", end))
    }


class Google:
    def __init__(self):
        self.calendars = {}  # id: {"meta": the calendar, "events": {id: event}, "log": [id of each changed event]}
        self.numbers = itertools.count(1)
        self.log = []  # (method, path, query) of each request
        self.faults = []  # what the next requests get: (status, reason), or None for a good answer
        self.oldest_mark = 0  # an older mark (syncToken) gets the answer 410
        self.refresh = "refresh-secret-1"
        self.access = "access-1"
        self.codes = {}  # code of a sign-in: (status, answer)
        self.revoked = []
        self.form = None  # the last form for a key
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self.server.google = self
        self.address = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()

    # What the program asks

    def answer(self, method, path, query, raw, headers):
        self.log.append((method, path, query))
        if path == "/token":
            self.form = _fields(raw.decode())
            return self._new_key(self.form)
        if path == "/revoke":
            self.revoked.append(_fields(raw.decode())["token"])
            return 200, {}
        fault = self.faults.pop(0) if self.faults else None
        if fault:
            return self.error(*fault)
        if headers.get("Authorization") != f"Bearer {self.access}":
            return self.error(401, "authError")
        body = json.loads(raw) if raw else {}
        if path == "/calendars" and method == "POST":
            return self._new_calendar(body)
        return self._in_a_calendar(method, path, query, body, headers.get("If-Match"))

    @staticmethod
    def error(status, reason):
        error = {"code": status, "errors": [{"reason": reason}], "message": "a text with a title in it"}
        return status, {"error": error}

    def _new_key(self, form):
        refused = 400, {"error": "invalid_grant"}
        if form["grant_type"] != "refresh_token":
            return self.codes.get(form["code"], refused)
        if form["refresh_token"] != self.refresh or self.revoked:
            return refused
        self.access = f"access-{next(self.numbers)}"
        return 200, {"access_token": self.access, "expires_in": 3599}

    def _new_calendar(self, body):
        key = f"c{next(self.numbers)}@group.calendar.google.com"
        self.calendars[key] = {"meta": {"id": key, **body}, "events": {}, "log": []}
        return 200, self.calendars[key]["meta"]

    def _in_a_calendar(self, method, path, query, body, wanted_etag):
        _, _, calendar_id, *rest = path.split("/")  # /calendars/ID, then /events, then /ID of the event
        calendar = self.calendars.get(urllib.parse.unquote(calendar_id))
        if not calendar:
            return self.error(404, "notFound")
        match method, rest:
            case _, []:
                return 200, calendar["meta"]
            case "POST", ["events"]:
                return self._insert(calendar, body)
            case _, ["events"]:
                return self._list(calendar, query)
            case _, ["events", event_id]:
                return self._one_event(method, calendar, calendar["events"].get(event_id), body, wanted_etag)

    def _one_event(self, method, calendar, event, body, wanted_etag):
        if not event:
            return self.error(404, "notFound")
        if method == "GET":
            return 200, copy.deepcopy(event)
        if event["status"] == "cancelled":
            return self.error(410, "deleted")
        if wanted_etag and wanted_etag != event["etag"]:
            return self.error(412, "conditionNotMet")
        if method == "DELETE":
            self.write(calendar, {**event, "status": "cancelled"})
            return 204, None
        return 200, self.write(calendar, {**body, "id": event["id"], "status": "confirmed"})

    def _insert(self, calendar, body):
        key = body.get("id")
        if key in calendar["events"]:
            return self.error(409, "duplicate")
        if key:
            assert re.fullmatch(r"[a-v0-9]{5,1024}", key), f"Google does not take this id: {key}"
        else:
            key = f"made{next(self.numbers)}by0google"
        return 200, self.write(calendar, {**body, "id": key, "status": "confirmed"})

    def _list(self, calendar, query):
        assert not set(query) - {"maxResults", "syncToken", "pageToken"}, query
        if "syncToken" in query:
            mark = int(query["syncToken"].removeprefix("sync"))
            if mark < self.oldest_mark:
                return self.error(410, "fullSyncRequired")
            found = self._changed_since(calendar, mark)
        else:
            found = _not_deleted(calendar)
        first = int(query.get("pageToken", 0))
        after = first + EVENTS_ON_A_PAGE
        if after < len(found):
            following = {"nextPageToken": str(after)}
        else:
            following = {"nextSyncToken": f"sync{len(calendar['log'])}"}
        return 200, {"items": copy.deepcopy(found[first:after]), **following}

    @staticmethod
    def _changed_since(calendar, mark):
        """Each event one time. Of a deleted one Google gives only the id."""
        events = [calendar["events"][key] for key in dict.fromkeys(calendar["log"][mark:])]
        return [
            {"id": event["id"], "status": "cancelled"} if event["status"] == "cancelled" else event for event in events
        ]

    def write(self, calendar, event):
        for side in ("start", "end"):
            if "dateTime" in event.get(side, {}):
                assert event["start"]["dateTime"] < event["end"]["dateTime"], event
        event["etag"] = f'"{next(self.numbers)}"'
        calendar["events"][event["id"]] = event
        calendar["log"].append(event["id"])
        return copy.deepcopy(event)

    # What the person does on the phone

    @property
    def only(self):
        """The one calendar that the program made."""
        return next(iter(self.calendars.values()))

    def events(self):
        return _not_deleted(self.only)

    def shown(self):
        return {event.get("summary"): event for event in self.events()}

    def edit(self, title, **more):
        return self.change(self.shown()[title], **more)

    def change(self, event, **more):
        return self.write(self.only, {**event, **more})

    def delete(self, title):
        self.edit(title, status="cancelled")

    def restore(self, event_id):
        self.change(self.only["events"][event_id], status="confirmed")

    def add(self, title, start, end, **more):
        key = f"made{next(self.numbers)}by0hand"
        event = {"id": key, "status": "confirmed", "summary": title, **span(start, end), **more}
        return self.write(self.only, event)


class _Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def handle_any(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        url = urllib.parse.urlsplit(self.path)
        status, answer = self.server.google.answer(self.command, url.path, _fields(url.query), raw, self.headers)
        body = json.dumps(answer).encode() if answer is not None else b""
        self.send_response(status)
        self.send_header("Content-Length", str(len(body)))
        if status == 302:
            self.send_header("Location", "http://127.0.0.1:1/elsewhere")
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = do_PUT = do_DELETE = handle_any


def _fields(text):
    return {name: values[-1] for name, values in urllib.parse.parse_qs(text).items()}


def _not_deleted(calendar):
    return [event for event in calendar["events"].values() if event["status"] != "cancelled"]


def main(folder, *steps):
    false_google = Google()
    door.API = false_google.address
    door.TOKEN = false_google.address + "/token"
    key = pathlib.Path(folder) / "google-token-of-the-test"
    key.write_text(json.dumps({"client_id": "client-1", "refresh_token": false_google.refresh}))
    cal = Calendar(f"{folder}/data.db")
    for step in steps:
        name, _, rest = step.partition(":")
        match name:
            case "on":
                cal.set_settings({"google": {"on": True}}, "you")
            case "round":
                google.once(cal, google.Door(key, lambda seconds: None))
            case "lose":
                for title in list(false_google.shown())[: int(rest)]:
                    false_google.delete(title)
            case "move":
                title, start, end = re.fullmatch(r"([^:]+):(.+Z):(.+Z)", rest).groups()
                false_google.edit(title, **span(start, end))
            case _:
                raise SystemExit(f"There is no step {name}.")
    key.unlink()


if __name__ == "__main__":
    main(*sys.argv[1:])

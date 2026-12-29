"""The requests to Google: the key, the pace, and the waiting when Google says "later"."""

import json
import os
import pathlib
import random
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://www.googleapis.com/calendar/v3"
TOKEN = "https://oauth2.googleapis.com/token"
REVOKE = "https://oauth2.googleapis.com/revoke"

SECONDS_BETWEEN_REQUESTS = 0.12  # Google allows 600 requests a minute for one person
SECONDS_BEFORE_THE_NEXT_TRY = (1, 2, 4, 8, 16, 32)
MOST_LOST_REQUESTS = 2
ERRORS_WITH_A_MEANING = (400, 404, 409, 410, 412)
NOT_THE_ORGANIZER = "forbiddenForNonOrganizer"  # it is about one event: another person made it
TOO_FAST = ("rateLimitExceeded", "userRateLimitExceeded")
SIGN_IN = "python3 -m core.google login"


class Problem(Exception):
    """This round did not work. The text is for the owner: no key and no title in it."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):  # a redirect would take the key to another server
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def http_ask(method, url, headers, data=None):
    """The status and the JSON of the answer. The status 0 says that there is no connection."""
    request = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with _opener.open(request, timeout=30) as answer:
            status, raw = answer.status, answer.read(30_000_000)
    except urllib.error.HTTPError as error:
        status, raw = error.code, error.read(100_000)
    except OSError:
        return 0, {}
    try:
        return status, json.loads(raw) if raw else {}
    except ValueError:
        return status, {}


def send_form(url, fields):
    """The requests about the key are forms. All others are JSON."""
    headers = {"Content-Type": "application/x-www-form-urlencoded"}
    return http_ask("POST", url, headers, urllib.parse.urlencode(fields).encode())


def reason_of(answer):
    """The word that names an error. The calendar gives it in a list of errors, the sign-in as a text."""
    error = answer.get("error") if isinstance(answer, dict) else None
    if isinstance(error, dict):
        details = [detail for detail in error.get("errors") or [] if isinstance(detail, dict)]
        error = details[0].get("reason") if details else None
    return str(error or "")[:60]


def key_path(folder):
    named = os.environ.get("CALENDAR_GOOGLE_TOKEN")
    return pathlib.Path(named) if named else pathlib.Path(folder) / "google-token"


class Door:
    """`before_request` is called before each request: the lease of a long round is renewed there."""

    def __init__(self, path, sleep=time.sleep):
        self.path = pathlib.Path(path)
        self.sleep = sleep
        self.access_token = None
        self.before_request = lambda: None

    def saved_key(self):
        try:
            saved = json.loads(self.path.read_text(encoding="utf-8"))
            return {
                "client_id": str(saved["client_id"]),
                "refresh_token": str(saved["refresh_token"]),
                "client_secret": str(saved.get("client_secret") or ""),
            }
        except (OSError, ValueError, KeyError, TypeError):
            raise Problem(f"There is no key for Google. Sign in: {SIGN_IN}") from None

    def ask(self, method, path, body=None, etag=None, **query):
        """The status and the answer. A status that is not good and has no meaning for a round is a Problem.

        `etag`: Google does it only when this is still the version there."""
        url = API + path + ("?" + urllib.parse.urlencode(query) if query else "")
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if etag:
            headers["If-Match"] = etag
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode()

        has_new_token = False
        lost_requests = 0
        for seconds in (*SECONDS_BEFORE_THE_NEXT_TRY, None):
            status, answer = self._ask_once(method, url, headers, data)
            is_about_one_event = status == 403 and reason_of(answer) == NOT_THE_ORGANIZER
            if 200 <= status < 300 or status in ERRORS_WITH_A_MEANING or is_about_one_event:
                return status, answer
            if status == 401 and not has_new_token:
                self.access_token = None
                has_new_token = True
                continue
            lost_requests += status == 0
            is_last_try = seconds is None or lost_requests > MOST_LOST_REQUESTS
            if is_last_try or not _can_work_later(status, answer):
                raise _problem_with(status, answer)
            self.sleep(seconds + random.random())
        raise Problem("Google does not answer")

    def _ask_once(self, method, url, headers, data):
        self.before_request()
        self.sleep(SECONDS_BETWEEN_REQUESTS)
        if not self.access_token:
            self._renew_access_token()
        return http_ask(method, url, {**headers, "Authorization": f"Bearer {self.access_token}"}, data)

    def _renew_access_token(self):
        fields = {**self.saved_key(), "grant_type": "refresh_token"}
        status, answer = send_form(TOKEN, {name: value for name, value in fields.items() if value})
        if status == 200 and answer.get("access_token"):
            self.access_token = answer["access_token"]
        elif reason_of(answer) == "invalid_grant":
            raise Problem(f"The access to Google has ended. Sign in again: {SIGN_IN}")
        elif status in (0, 429) or status >= 500:
            raise Problem("Google does not answer")
        else:
            raise Problem(f"Google refuses the key (error {status})")


def _can_work_later(status, answer):
    is_too_fast = status == 429 or (status == 403 and reason_of(answer) in TOO_FAST)
    return status == 0 or status >= 500 or is_too_fast


def _problem_with(status, answer):
    if status == 0:
        return Problem("There is no connection to Google")
    return Problem(f"Google says: {status} {reason_of(answer)}".strip())

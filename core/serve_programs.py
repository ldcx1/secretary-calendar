"""The doors of the small web server for other programs: /api with a key, and /mcp for a program that speaks MCP.

A key and the cookie of a person are two separate ways in. A request with a key never uses the cookie, and it is
refused when it comes from a web page: a page in your browser may use neither."""

import re
import sqlite3
import sys
import threading
import time
import urllib.parse
from collections import deque

from . import keys, mcp
from .clock import Wrong
from .serve_head import NotLetIn
from .workers import workers

READING = ("GET", "HEAD")
MOST_BYTES = 2_000_000
MOST_REQUESTS = 600  # of one key in a minute
WRONG_TYPE = (TypeError, AttributeError, OverflowError, sqlite3.ProgrammingError)  # a list in the place of a text
HOW_TO_SEND_A_KEY = "send the key in this form, without quotes: Authorization: Bearer cal_..."
KEY_IN_ADDRESS = "a key in the address ends up in logs. Send it as a header: Authorization: Bearer cal_..."
WORDS_OF_A_PERSON = ("/api/quick", "text")  # the address and its field. A title may begin as a key does
GOOD_FORM = re.compile(rf"bearer +({keys.PREFIX}\S*) *", re.IGNORECASE)
BEGIN_OF_A_KEY = re.compile(rf"(?<![^\s\"'])(?:{keys.PREFIX})")
HEADERS_WITH_OTHER_WORDS = ("cookie", "user-agent")  # another program can have a cookie with such a name
MOST_WRONG_KEYS = 20  # in a minute, all together. A good key always works.


class Limits:
    """How often something happened in the last minute."""

    def __init__(self):
        self.moments = {}
        self.lock = threading.Lock()

    def is_over(self, name, most):
        """Count one more, or say that there were too many."""
        now = time.monotonic()
        with self.lock:
            moments = self.moments.setdefault(name, deque())
            while moments and moments[0] <= now - 60:
                moments.popleft()
            if len(moments) >= most:
                return True
            moments.append(now)
            return False

    def forget(self, name):
        with self.lock:
            self.moments.pop(name, None)


class ProgramsPart:
    """A part of the Handler in serve.py."""

    def key_in_request(self):
        """A proxy before the calendar can use the header for its own login, so only a text that looks like one of our
        keys counts. In another header or in another form it is refused: with the cookie, or without a password, the
        program would think that its key works."""
        if self._has_key_in_address():
            raise NotLetIn(401, KEY_IN_ADDRESS, **{"WWW-Authenticate": "Bearer"})
        others = [(name, value) for name, value in self.headers.items() if name.lower() not in HEADERS_WITH_OTHER_WORDS]
        with_key = [name.lower() for name, value in others if BEGIN_OF_A_KEY.search(value)]
        if not with_key:
            return None
        in_good_form = GOOD_FORM.fullmatch(self.headers.get("Authorization", ""))
        if with_key != ["authorization"] or not in_good_form:
            raise NotLetIn(401, HOW_TO_SEND_A_KEY, **{"WWW-Authenticate": "Bearer"})
        return in_good_form[1]

    def _has_key_in_address(self):
        address = urllib.parse.urlsplit(self.path)
        fields = urllib.parse.parse_qsl(address.query, keep_blank_values=True)
        words = [field for field in fields if (address.path, field[0]) != WORDS_OF_A_PERSON]
        return any(BEGIN_OF_A_KEY.search(" ".join(field)) for field in words)

    def api_for_a_key(self, path, query):
        def answer(cal, key, data):
            if data is not None and not isinstance(data, dict):
                raise Wrong('the body must be an object: {"name": value}')
            try:
                return self.answer_of_api(cal, path, query, data, f"key:{key['name']}", key["right"])
            except WRONG_TYPE as error:
                self.server.log_fault()  # it can also be a fault of the calendar
                raise Wrong(f"a field has a wrong type ({error})") from None

        self.out(200, self._with_key(answer))

    def mcp(self):
        if self.command != "POST":
            raise NotLetIn(405, "this address takes only POST", Allow="POST")

        def answer(cal, key, message):
            has_new_headers = "Mcp-Method" in self.headers or "Mcp-Name" in self.headers
            is_older = self.headers.get("MCP-Protocol-Version") in mcp.OLDER and not has_new_headers
            who, log_fault = f"key:{key['name']}", self.server.log_fault
            return mcp.answer(cal, message, who, key["right"], is_older, self.headers, log_fault)

        given = self._with_key(answer)
        if given is None:
            self.out(202)
        else:
            self.say(_status_of(given), given)

    def _with_key(self, answer):
        """answer(calendar, key, body) for a good key. All others stop here, before the body is read."""
        if "Origin" in self.headers or "Sec-Fetch-Site" in self.headers:
            raise NotLetIn(403, "a key works in a program, and not in a web page")
        text = self.key_in_request()
        key = workers.submit(lambda: self._find(self.server.calendar(), text)).result()
        if self.server.limits.is_over(key["id"], MOST_REQUESTS):
            raise NotLetIn(429, f"{MOST_REQUESTS} requests in a minute at most", **{"Retry-After": "60"})
        data = None if self.command in READING else self.body(MOST_BYTES)

        def with_the_key_of_this_moment():
            """A body can take minutes. The person can remove the key before it is here."""
            cal = self.server.calendar()
            return answer(cal, self._find(cal, text), data)

        return workers.submit(with_the_key_of_this_moment).result()

    def _find(self, cal, text):
        key = keys.find(cal, text) if text else None
        if key:
            return key
        if self.server.limits.is_over("wrong keys", MOST_WRONG_KEYS):
            raise NotLetIn(429, "too many wrong keys. Wait one minute", **{"Retry-After": "60"})
        sys.stderr.write("a request without a good key\n")
        words = "this key is not valid" if text else "a key is missing: Authorization: Bearer cal_..."
        raise NotLetIn(401, words, **{"WWW-Authenticate": "Bearer"})


def _status_of(given):
    code = given.get("error", {}).get("code")
    if code is None:
        return 200
    return 404 if code == mcp.NO_METHOD else 400

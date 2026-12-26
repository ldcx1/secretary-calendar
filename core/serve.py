"""The calendar as a small web server of its own. Only the standard library of Python.

It speaks HTTP. Put a proxy with https before it when it is not on your own machine.

A program that has a model, agents or a board calls main(host): host.py."""

import argparse
import contextlib
import getpass
import hashlib
import hmac
import http.server
import json
import mimetypes
import os
import pathlib
import secrets
import sys
import time
import traceback
import urllib.parse

from . import api, google, host_calls, remind, rights, sample, work
from .calendar import Calendar
from .clock import Wrong, zone
from .host import Host, check
from .packing import pack
from .serve_head import HeadPart, NotLetIn
from .serve_programs import READING, Limits, ProgramsPart
from .workers import workers

WEB = pathlib.Path(__file__).resolve().parent.parent / "web" / "dist"
POLICY = (
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
    "font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; "
    "base-uri 'none'"
)
FLAGS = {
    "--sample": "fill an empty data folder with a sample",
    "--set-password": "ask for a password, save its hash, and end",
    "--no-login": "everybody on this computer sees the calendar: only for a test, and only on 127.0.0.1",
    "--feed-only": "serve only the feed (/feed/<secret>.ics) and send the reminders, beside another server",
    "--google": "keep the copy in Google too. It needs the switch in the settings, and python3 -m core.google login",
    "--no-reminders": "another program sends the reminders",
}
THIS_MACHINE = ("127.0.0.1", "localhost", "[::1]")
MOST_BYTES = 25_000_000
SECONDS_FOR_A_BODY = 300
MOST_BYTES_OF_A_STRANGER = 10_000
MOST_TRIES_IN_A_MINUTE = 5
NOT_PACKED_YET = ("text/", "application/", "image/svg")
SHORTEST_PASSWORD = 10
LONGEST_PASSWORD = 200
MOST_FAULTS_IN_THE_LOG = 20  # in a minute
SECONDS_SIGNED_IN = 30 * 86400


def hash_of(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**15, r=8, p=1, maxmem=2**26)
    return f"{salt}${digest.hex()}"


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, folder, login=True, feed_only=False, host=None):
        super().__init__(address, Handler)
        self.folder = pathlib.Path(folder)
        self.login = login
        self.feed_only = feed_only
        self.host = host or Host()
        self.limits = Limits()
        self.key = self._session_key()

    def calendar(self):
        return Calendar(self.folder / "data.db", zone=os.environ.get("CALENDAR_ZONE"))

    def handle_error(self, request, client_address):
        """A client that hangs up is no fault of the program."""
        if not isinstance(sys.exception(), OSError):
            self.log_fault()

    def log_fault(self, words=None):
        """The log can lie on the disk of the data. So who finds a fault cannot fill the disk with it, and also not a
        program that asks the same wrong thing each second. Without words it is the fault of this moment."""
        if not self.limits.is_over("faults in the log", MOST_FAULTS_IN_THE_LOG):
            sys.stderr.write(words or traceback.format_exc())

    def _session_key(self):
        path = self.folder / "session-key"
        with contextlib.suppress(FileExistsError), open(_new_private_file(path), "w", encoding="ascii") as file:
            file.write(secrets.token_hex(32))
        return path.read_text(encoding="ascii").strip().encode()

    def saved_hash(self):
        try:
            return (self.folder / "password").read_text(encoding="ascii").strip()
        except OSError:
            return ""

    def is_password(self, password):
        saved = self.saved_hash()
        salt = saved.partition("$")[0]
        return bool(saved) and hmac.compare_digest(hash_of(password, salt), saved)

    def cookie(self, until=None):
        """The end of the session and its signature. A new password changes the key, so it ends all sessions."""
        until = until or int(time.time()) + SECONDS_SIGNED_IN
        key = self.key + self.saved_hash().encode()
        return f"{until}.{hmac.new(key, str(until).encode(), 'sha256').hexdigest()}"

    def is_good_cookie(self, cookie):
        until = cookie.partition(".")[0]
        if not until.isdigit() or int(until) <= time.time():
            return False
        return hmac.compare_digest(cookie.encode(), self.cookie(int(until)).encode())


def _file_of_page(path):
    """None for each address that is no file of the page, also for a name that no disk can have."""
    with contextlib.suppress(OSError):
        target = (WEB / (path.lstrip("/") or "index.html")).resolve()
        if target.is_relative_to(WEB) and target.is_file():
            return target
    return None


def _json(data):
    return json.dumps(data, ensure_ascii=False).encode()


def _new_private_file(path, overwrite=False):
    """Nobody else can read it, also not for a moment. It stops with FileExistsError when it may not overwrite."""
    return os.open(path, os.O_WRONLY | os.O_CREAT | (os.O_TRUNC if overwrite else os.O_EXCL), 0o600)


class Handler(HeadPart, ProgramsPart, http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "calendar"
    sys_version = ""
    timeout = 30
    is_body_read = False
    is_answer_begun = False

    def log_message(self, *args):
        pass

    def log_request(self, code=0, size=None):
        """Only faults, and never the address: the one of the feed has a secret in it."""
        if code >= 500:
            self.server.log_fault(f"error {int(code)}\n")

    def out(self, code, body=b"", kind="application/json", **more):
        if kind.startswith(NOT_PACKED_YET):
            body, about_body = pack(body, self.headers.get("Accept-Encoding"))
            more.update(about_body)
        headers = {
            "Content-Type": kind,
            "Content-Length": str(len(body)),
            "Cache-Control": "no-store",
            "Content-Security-Policy": POLICY,
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "X-Frame-Options": "DENY",
            **more,
        }
        if self._has_unread_body():
            headers["Connection"] = "close"
        self.is_body_read = False  # one handler answers all requests of a connection
        self.is_answer_begun = True
        self.send_response(code)
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _has_unread_body(self):
        """The rest of a refused request must not stay in the connection: it would run as the next request, with
        headers that another site wrote."""
        if "Transfer-Encoding" in self.headers:
            return True  # body() knows only a length
        return "Content-Length" in self.headers and not self.is_body_read

    def say(self, code, data):
        self.out(code, _json(data))

    def _not_found(self):
        self.out(404, b"not found", "text/plain")

    def handle_any(self):
        self.is_answer_begun = False
        try:
            self._answer()
        except NotLetIn as refusal:
            self.out(refusal.status, _json({"error": str(refusal)}), **refusal.headers)
        except rights.Refused as error:
            self.say(403, {"error": str(error)})
        except Wrong as error:
            self.say(400, {"error": str(error)})
        except LookupError:
            address = urllib.parse.urlsplit(self.path).path[:200]
            self.say(404, {"error": f"this does not exist: {self.command} {address}"})
        except (ValueError, RecursionError):  # json gives the second one for thousands of brackets
            self.say(400, {"error": "this is not valid"})
        except Exception as error:
            is_client_gone = self.is_answer_begun and isinstance(error, OSError)
            if is_client_gone:
                self.close_connection = True
            else:
                self._say_own_fault()

    def _say_own_fault(self):
        """The traceback goes into the log, without the address: the one of the feed has a secret in it."""
        self.server.log_fault()
        if self.is_answer_begun:
            self.close_connection = True
        else:
            self.say(500, {"error": "The calendar has an error. The log of its server says more."})

    do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = handle_any

    def _answer(self):
        self.refuse_a_doubtful_head()
        url = urllib.parse.urlsplit(self.path)
        path = urllib.parse.unquote(url.path)
        is_reading = self.command in READING
        if not self._has_our_name():
            self.out(403, b"without a login only 127.0.0.1", "text/plain")
        elif path == "/healthz":
            self.out(200, b"ok", "text/plain")
        elif is_reading and path.startswith("/feed/"):
            self._feed(path.removeprefix("/feed/").removesuffix(".ics"))
        elif self.server.feed_only:
            self._not_found()
        elif path.startswith("/api/"):
            fields = {name: values[-1] for name, values in urllib.parse.parse_qs(url.query).items()}
            self._api(path.removeprefix("/api"), fields)
        elif path == "/mcp":
            self.mcp()
        elif path.startswith("/.well-known/"):
            self._not_found()  # a program looks for another way to sign in, and the page is no answer
        elif self.key_in_request():
            raise NotLetIn(404, "the addresses for a program begin with /api/")
        elif is_reading:
            self.file(path)
        else:
            self._not_found()

    def _has_our_name(self):
        """Another site can give its own name to this address, and read a calendar without a login in your browser."""
        host = self.headers.get("Host", "")
        return self.server.login or host in THIS_MACHINE or host.rpartition(":")[0] in THIS_MACHINE

    def _feed(self, secret):
        data = workers.submit(lambda: api.feed(self.server.calendar(), secret)).result()
        if data:
            self.out(200, data, "text/calendar; charset=utf-8")
        else:
            self._not_found()

    def _api(self, path, query):
        if self.key_in_request():
            self.api_for_a_key(path, query)
            return
        is_writing = self.command not in READING
        if is_writing and not self._is_from_our_page():
            self.say(403, {"error": "this request does not come from the page of the calendar, and it has no key"})
            return
        if path == "/login":
            if is_writing:
                self._sign_in(self.body(MOST_BYTES_OF_A_STRANGER))
            else:
                self.say(200, {"needed": self.server.login})
            return
        if path == "/logout" and is_writing:
            self.out(200, b"{}", **{"Set-Cookie": self._new_cookie("", seconds=0)})
            return
        self._refuse_without_sign_in()
        data = self.body() if is_writing else None
        self._refuse_without_sign_in()  # the body can take minutes, and a new password can end the session before that
        if is_writing and path.startswith("/host/"):
            self._ask_host(path.removeprefix("/host/"), data)
            return
        self.out(200, workers.submit(lambda: self.answer_of_api(self.server.calendar(), path, query, data)).result())

    def answer_of_api(self, cal, path, query, data, who="you", right=rights.PERSON):
        return _json(api.call(cal, self.command, path, query, data, who, right))

    def _ask_host(self, name, data):
        """It can take long, because the host can ask other servers. So it does not hold one of the workers."""
        cal = self.server.calendar()
        host = self.server.host
        data = data if isinstance(data, dict) else {}
        try:
            if name == "talk":
                answer = host_calls.talk_call(cal, host, data)
            else:
                answer = host_calls.call(cal, host, name, data, "you")
        except Wrong:
            raise
        except (LookupError, ValueError):
            is_gone = name == "talk" and data.get("do") == "read"
            if not is_gone:  # it can be a mistake in the host, and nothing else says so
                self.server.log_fault()
            raise
        self.say(200, answer)

    def _is_from_our_page(self):
        """A cookie alone is not enough for a write: another site can use it."""
        site = self.headers.get("Sec-Fetch-Site")
        if site is not None:
            return site == "same-origin"
        origin = self.headers.get("Origin")
        return bool(origin) and urllib.parse.urlsplit(origin).netloc == self.headers.get("Host")

    def _refuse_without_sign_in(self):
        if not self._is_signed_in():
            raise NotLetIn(401, "sign in, or send a key: Authorization: Bearer cal_...")

    def _is_signed_in(self):
        if not self.server.login:
            return True
        for part in self.headers.get("Cookie", "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == self._cookie_name() and self.server.is_good_cookie(value):
                return True
        return False

    def _is_https(self):
        return self.headers.get("X-Forwarded-Proto") == "https"

    def _cookie_name(self):
        """A browser takes a name with __Host- only over https, and then no other site can set this cookie."""
        return "__Host-calendar" if self._is_https() else "calendar"

    def _new_cookie(self, value, seconds):
        secure = "; Secure" if self._is_https() else ""
        return f"{self._cookie_name()}={value}; Path=/; HttpOnly; SameSite=Strict; Max-Age={seconds}{secure}"

    def body(self, most=MOST_BYTES):
        if "Transfer-Encoding" in self.headers:  # an empty body in its place would be another request
            raise NotLetIn(411, "send the body in one piece, with the header Content-Length")
        size = int(self.headers.get("Content-Length") or 0)
        if size > most:
            raise Wrong(f"this is larger than {most:,} bytes")
        try:
            raw = self._read(size)
        except OSError as error:  # the line is lost, or nothing came for some time
            raise Wrong("the rest of this request did not come") from error
        self.is_body_read = True
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            raise Wrong("only JSON, with the header Content-Type: application/json")
        try:
            return json.loads(raw or b"{}")
        except ValueError as error:
            raise Wrong(f"the body is not JSON: {error}") from None

    def _read(self, size):
        """A client that sends one byte from time to time does not hold its thread without an end."""
        until = time.monotonic() + SECONDS_FOR_A_BODY
        raw = bytearray()
        while len(raw) < size and (part := self.connection_file.read1(min(size - len(raw), 65536))):
            raw += part
            if time.monotonic() > until:
                raise TimeoutError
        return raw

    def _sign_in(self, data):
        if self.server.limits.is_over("sign in", MOST_TRIES_IN_A_MINUTE):
            self.say(429, {"error": "too many tries. Wait one minute"})
            return
        password = str(data.get("password", "")) if isinstance(data, dict) else ""
        if not self.server.is_password(password[:LONGEST_PASSWORD]):
            sys.stderr.write("a sign-in with a wrong password\n")
            self.say(403, {"error": "wrong password"})
            return
        self.server.limits.forget("sign in")
        self.out(200, b"{}", **{"Set-Cookie": self._new_cookie(self.server.cookie(), SECONDS_SIGNED_IN)})

    def file(self, path):
        """A file of the page. All other addresses are the page itself, also one that leads out of the folder."""
        target = _file_of_page(path) or WEB / "index.html"
        if not target.is_file():
            self.out(503, b"the page is not built. Run: bash web/build.sh", "text/plain")
            return
        kind = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if target.suffix == ".webmanifest":
            kind = "application/manifest+json"
        # The build gives a changed file in assets/ a new name.
        is_asset = target.parent.name == "assets"
        keep = "private, max-age=31536000, immutable" if is_asset else "no-cache"
        self.out(200, target.read_bytes(), kind, **{"Cache-Control": keep})


def main(host=None):
    try:
        if host:
            check(host)
    except Wrong as mistake:
        raise SystemExit(f"The calendar cannot start: {mistake}") from None
    args = _arguments()
    folder = pathlib.Path(args.data)
    with _faults_in_one_sentence():
        zone("UTC")
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        if args.set_password:
            _set_password(folder / "password")
            return
        if not args.no_login and not args.feed_only and not (folder / "password").exists():
            raise SystemExit("No password yet. Run this program with --set-password first.")
        server = Server((args.host, args.port), folder, not args.no_login, args.feed_only, host)
    if args.sample:
        sample.fill(server.calendar())
    if server.host.model and not args.feed_only:  # else the orders that run are of another program on the same data
        work.start(server.calendar)
    if not args.no_reminders:
        remind.start(server.calendar, server.host.board)
    if args.google:
        google.start(server.calendar)
    print(f"The calendar runs: http://{args.host}:{server.server_port}", flush=True)
    with contextlib.suppress(KeyboardInterrupt):
        server.serve_forever()


@contextlib.contextmanager
def _faults_in_one_sentence():
    try:
        yield
    except Wrong:
        raise SystemExit("This computer has no time zones. Install them: python3 -m pip install tzdata") from None
    except OSError as error:  # the port is in use, or the folder belongs to another user
        raise SystemExit(f"The calendar cannot start: {error}") from None


def _arguments():
    parser = argparse.ArgumentParser(
        prog="python3 -m core.serve", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    data = os.environ.get("CALENDAR_DATA", "data")
    parser.add_argument("--data", default=data, help="the folder with data.db. Without it: data")
    parser.add_argument("--port", type=int, default=9100, help="without it: 9100")
    parser.add_argument("--host", default="127.0.0.1", help="without it: 127.0.0.1, only this computer")
    for flag, words in FLAGS.items():
        parser.add_argument(flag, action="store_true", help=words)
    args = parser.parse_args()
    if args.no_login and args.host not in THIS_MACHINE:
        parser.error("--no-login works only with --host 127.0.0.1")
    return args


def _set_password(path):
    try:
        password, again = getpass.getpass("New password: "), getpass.getpass("Again: ")
    except EOFError:  # no terminal, and fewer than two lines on the standard input
        password = again = ""
    if not SHORTEST_PASSWORD <= len(password) <= LONGEST_PASSWORD or password != again:
        length = f"{SHORTEST_PASSWORD} to {LONGEST_PASSWORD}"
        raise SystemExit(f"The password needs {length} characters, two times the same.")
    with open(_new_private_file(path, overwrite=True), "w", encoding="ascii") as file:
        file.write(hash_of(password))
    print("Saved.")


if __name__ == "__main__":
    main()

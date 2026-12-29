"""Sign in to Google and out, in the terminal.

The browser asks the person, Google sends the answer to this machine (127.0.0.1), and the key goes into its file."""

import base64
import hashlib
import hmac
import http.server
import json
import os
import pathlib
import secrets
import time
import urllib.parse
import webbrowser

from . import door
from .door import Door, Problem, reason_of, send_form

SCOPE = "https://www.googleapis.com/auth/calendar.app.created"
SIGN_IN_PAGE = "https://accounts.google.com/o/oauth2/v2/auth"


def sign_in(client, path, browse=True, say=print, wait=300):
    """`client` is the file of the OAuth client or an older key, `path` the file for the new key, `wait` the seconds for
    the person."""
    client_id, client_secret = _read_client(client)
    verifier = secrets.token_urlsafe(64)
    with _AnswerServer(state=secrets.token_urlsafe(24)) as server:
        url = _sign_in_url(client_id, server, verifier)
        say(f"Open this page in a browser on this machine, and say yes:\n\n{url}\n")
        if browse:
            webbrowser.open(url)
        answer = server.wait_for_the_answer(wait)
    if not answer:
        raise Problem("No answer came")
    if "code" not in answer:
        raise Problem("You said no, or Google refused it")
    fields = {
        "client_id": client_id,
        **({"client_secret": client_secret} if client_secret else {}),
        "code": answer["code"],
        "code_verifier": verifier,
        "grant_type": "authorization_code",
        "redirect_uri": server.address,
    }
    key = {"client_id": client_id, "client_secret": client_secret, "refresh_token": _ask_for_the_key(fields)}
    return _write_key(pathlib.Path(path), key)


def sign_out(path):
    """Tell Google that the key is no longer good, then remove it. The calendar in Google stays: you delete it there."""
    key = Door(path).saved_key()["refresh_token"]
    status, _ = send_form(door.REVOKE, {"token": key})
    pathlib.Path(path).unlink()
    return status == 200


def _read_client(path):
    """The file from Google has the client in "installed". Our own key file has the same two values without it."""
    try:
        saved = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
        client = saved.get("installed", saved)
        return str(client["client_id"]), str(client.get("client_secret") or "")
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        raise Problem("This is not the file of an OAuth client of the type “Desktop app”") from None


def _sign_in_url(client_id, server, verifier):
    """Google gets only the hash of `verifier`. So a program that sees the answer cannot get the key with it (PKCE)."""
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    query = {
        "client_id": client_id,
        "redirect_uri": server.address,
        "response_type": "code",
        "scope": SCOPE,
        "state": server.state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    return f"{SIGN_IN_PAGE}?{urllib.parse.urlencode(query)}"


def _ask_for_the_key(fields):
    status, answer = send_form(door.TOKEN, fields)
    if status != 200 or not answer.get("refresh_token"):
        raise Problem(f"Google gave no key ({status} {reason_of(answer)})")
    if SCOPE not in str(answer.get("scope", "")).split():
        raise Problem("The box for the calendar was not ticked. Sign in again and tick it")
    return answer["refresh_token"]


def _write_key(path, key):
    """A new file from the start, so nobody else can read the key, also not for a moment."""
    new = path.with_name(path.name + ".new")
    new.unlink(missing_ok=True)
    with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as file:
        json.dump(key, file)
    os.replace(new, path)
    return path


class _AnswerServer(http.server.ThreadingHTTPServer):
    """Waits on this machine for the answer of Google. `state` is a secret that comes back only from our own page.

    Each connection has a thread: a program that connects and says nothing does not hold the others."""

    def __init__(self, state):
        super().__init__(("127.0.0.1", 0), _AnswerPage)
        self.address = f"http://127.0.0.1:{self.server_port}"
        self.state = state
        self.answer = {}
        self.timeout = 1

    def wait_for_the_answer(self, seconds):
        until = time.time() + seconds
        while not self.answer and time.time() < until:
            self.handle_request()
        return self.answer


class _AnswerPage(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        query = {name: values[-1] for name, values in urllib.parse.parse_qs(url.query).items()}
        has_our_state = hmac.compare_digest(query.get("state", "").encode(), self.server.state.encode())
        is_from_google = url.path == "/" and has_our_state
        text = b"This did not work. Look in the terminal."
        if is_from_google and "code" in query:
            text = b"Done. You can close this page."
        self.send_response(200 if is_from_google else 400)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(text)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(text)
        if is_from_google:
            self.server.answer = query  # it ends the wait, so the page is complete before

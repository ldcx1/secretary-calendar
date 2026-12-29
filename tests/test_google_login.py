"""The sign-in to Google, the sign-out, and the command line of the copy."""

import base64
import contextlib
import hashlib
import io
import json
import os
import socket
import stat
import threading
import urllib.parse
import urllib.request
from unittest import mock

from core import google
from core.google import __main__ as terminal
from core.google import door, login
from tests.test_google import Copying


def fields_of(query):
    return {name: values[0] for name, values in urllib.parse.parse_qs(query).items()}


class SignIn(Copying):
    def client(self, **more):
        path = self.folder / "client.json"
        path.write_text(json.dumps({"installed": {"client_id": "client-9", "client_secret": "secret-9", **more}}))
        return path

    def sign_in(self, scope=login.SCOPE, state=None, refused=False):
        """A sign-in where the person clicks at once: with the given state, or with the one that we sent."""

        def open_browser(url):
            self.asked = fields_of(urllib.parse.urlsplit(url).query)
            self.google.codes["code-1"] = 200, {"access_token": "a", "refresh_token": "refresh-new", "scope": scope}
            back = {"error": "access_denied"} if refused else {"code": "code-1"}
            back["state"] = state or self.asked["state"]
            address = f"{self.asked['redirect_uri']}/?{urllib.parse.urlencode(back)}"
            threading.Thread(target=click, args=(address,), daemon=True).start()

        def click(address):
            with contextlib.suppress(OSError):
                urllib.request.urlopen(address, timeout=5).read()

        seconds = 3 if state else 20
        with mock.patch.object(login.webbrowser, "open", open_browser):
            return login.sign_in(self.client(), self.folder / "new-token", say=lambda text: None, wait=seconds)

    def test_sign_in(self):
        path = self.sign_in()
        self.assertEqual(
            json.loads(path.read_text()),
            {"client_id": "client-9", "client_secret": "secret-9", "refresh_token": "refresh-new"},
        )
        self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)
        self.assertEqual(
            (self.asked["scope"], self.asked["code_challenge_method"]),
            ("https://www.googleapis.com/auth/calendar.app.created", "S256"),
        )
        self.assertTrue(self.asked["redirect_uri"].startswith("http://127.0.0.1:"))
        digest = hashlib.sha256(self.google.form["code_verifier"].encode()).digest()
        self.assertEqual(self.asked["code_challenge"], base64.urlsafe_b64encode(digest).decode().rstrip("="))

    def test_it_does_not_take_a_wrong_answer(self):
        for how, text in (
            ({"state": "x"}, "No answer"),
            ({"refused": True}, "said no"),
            ({"scope": "openid"}, "not ticked"),
        ):
            with self.assertRaisesRegex(google.Problem, text):
                self.sign_in(**how)
            self.assertFalse((self.folder / "new-token").exists())
        for other in ('{"web": {}}', "[]", '{"installed": null}'):
            (self.folder / "client.json").write_text(other)
            with self.assertRaisesRegex(google.Problem, "Desktop app"):
                login.sign_in(self.folder / "client.json", self.key)

    def test_sign_in_again_with_the_old_key(self):
        """Google shows the secret of a client only one time, and the person deleted that file."""
        with mock.patch.object(self, "client", return_value=self.key):
            key = json.loads(self.sign_in().read_text())
        self.assertEqual(key, {"client_id": "client-1", "client_secret": "secret-1", "refresh_token": "refresh-new"})

    def test_a_program_that_connects_and_says_nothing(self):
        """Each program on this computer can find the port. It must not stop the answer of the browser."""
        pages = []

        def answer(address):
            with contextlib.suppress(OSError):
                pages.append(urllib.request.urlopen(f"{address}/?state=ours&code=c", timeout=5).read())

        with login._AnswerServer(state="ours") as server, socket.create_connection(server.server_address) as quiet:
            hang_up = threading.Timer(8, quiet.shutdown, (socket.SHUT_RDWR,))
            hang_up.start()
            browser = threading.Thread(target=answer, args=(server.address,))
            browser.start()
            self.assertEqual(server.wait_for_the_answer(6), {"state": "ours", "code": "c"})
            browser.join()
            hang_up.cancel()
        self.assertEqual(pages, [b"Done. You can close this page."])

    def test_sign_out(self):
        self.assertTrue(login.sign_out(self.key))
        self.assertEqual((self.key.exists(), self.google.revoked), (False, ["refresh-secret-1"]))
        with self.assertRaisesRegex(google.Problem, "no key"):
            self.go()

    def once_in_the_terminal(self):
        printed = io.StringIO()
        with (
            mock.patch("sys.argv", ["x", "once", "--data", str(self.folder)]),
            mock.patch.object(door.time, "sleep"),
            contextlib.redirect_stdout(printed),
        ):
            terminal.main()
        return printed.getvalue()

    def test_the_terminal(self):
        self.add("Ana", "2026-12-24T14:00", 30)
        self.assertEqual((self.once_in_the_terminal(), self.titles()), ("Done.\n", ["Ana"]))
        for number in range(9):
            self.add(f"Task {number}", "2026-12-25T14:00", 30)
        self.once_in_the_terminal()
        for number in range(5):
            self.google.delete(f"Task {number}")
        self.assertEqual(
            self.once_in_the_terminal(), "Done.\nThe way back waits for your answer in the settings (deleted).\n"
        )
        self.google.calendars.clear()
        with self.assertRaises(SystemExit) as end:
            self.once_in_the_terminal()
        self.assertIn("not there any more", str(end.exception.code))

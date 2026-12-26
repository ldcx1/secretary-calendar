"""The small web server: who can come in, and what it refuses."""

import contextlib
import gzip
import io
import json
import os
import pathlib
import re
import socket
import subprocess
import sys
import threading
from unittest import mock

from core import api, keys, serve
from core.serve import hash_of
from tests.base import Case
from tests.web import Web

ROOT = pathlib.Path(__file__).resolve().parents[1]


class Server(Web):
    def test_a_fault_of_the_program_is_an_answer(self):
        with self.log() as log, mock.patch.object(api, "call", side_effect=RuntimeError("a bug")):
            code, body, _ = self.ask("GET", "/api/range?from=2026-12-21", **self.cookie())
        self.assertEqual(
            (code, json.loads(body)), (500, {"error": "The calendar has an error. The log of its server says more."})
        )
        self.assertIn("RuntimeError: a bug", log.getvalue())
        self.assertNotIn("2026-12-21", log.getvalue())

    def test_the_log_of_a_fault_does_not_have_the_secret_of_the_feed(self):
        with self.log() as log, mock.patch.object(api, "feed", side_effect=RuntimeError("a bug")):
            self.assertEqual(self.status("GET", "/feed/the-secret-of-the-feed.ics"), 500)
        self.assertIn("RuntimeError: a bug", log.getvalue())
        self.assertNotIn("the-secret-of-the-feed", log.getvalue())

    def test_a_fault_in_the_middle_of_an_answer_only_closes(self):
        def send_the_head_and_break(handler):
            handler.flush_headers()
            raise RuntimeError("a bug")

        with self.log(), mock.patch.object(serve.Handler, "end_headers", send_the_head_and_break):
            answer = self.send("GET /healthz HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
        self.assertEqual(answer.count(b"HTTP/1.1"), 1)
        self.assertNotIn(b"500", answer)

    def test_a_request_that_stops_in_the_middle_is_no_fault_of_the_program(self):
        with (
            self.log() as log,
            mock.patch.object(serve.Handler, "timeout", 0.2),
            socket.create_connection(self.server.server_address, timeout=5) as connection,
        ):
            connection.sendall(self.post_text("/api/login", "{", length="Content-Length: 50").encode())
            answer = connection.recv(65536)
        self.assertIn(b"HTTP/1.1 400", answer)
        self.assertEqual(log.getvalue(), "")

    def test_an_address_that_nobody_can_read(self):
        with self.log() as log:
            self.assertIn(b"HTTP/1.1 400", self.send("GET http://[/ HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n"))
        self.assertEqual(log.getvalue(), "")

    def test_login(self):
        self.assertEqual(self.status("GET", "/api/start"), 401)
        self.assertEqual(self.status("POST", "/api/login", {"password": "wrong"}, Sec_Fetch_Site="same-origin"), 403)
        code, _, head = self.ask(
            "POST",
            "/api/login",
            {"password": "a long password"},
            Sec_Fetch_Site="same-origin",
            X_Forwarded_Proto="https",
        )
        self.assertEqual(code, 200)
        self.assertRegex(head["Set-Cookie"], r"^__Host-calendar=.*HttpOnly; SameSite=Strict; .*Secure")
        cookie = head["Set-Cookie"].split(";")[0]
        signed_in = {"Cookie": cookie, "X_Forwarded_Proto": "https"}
        self.assertEqual(self.status("GET", "/api/start", **signed_in), 200)
        forged = cookie[:-1] + ("0" if cookie[-1] != "0" else "1")
        self.assertEqual(self.status("GET", "/api/start", Cookie=forged, X_Forwarded_Proto="https"), 401)
        self.assertEqual(
            self.status("POST", "/api/item", {"title": "x"}, **signed_in, Sec_Fetch_Site="same-origin"), 200
        )
        for from_another_site in (
            {"Sec_Fetch_Site": "same-site"},
            {"Sec_Fetch_Site": "cross-site"},
            {"Origin": "http://other.example"},
            {},
        ):
            self.assertEqual(self.status("POST", "/api/item", {"title": "y"}, **signed_in, **from_another_site), 403)
        self.assertEqual(len(self.cal.tasks()), 1)

    def test_sign_out(self):
        for more, name in (({}, "calendar"), ({"X_Forwarded_Proto": "https"}, "__Host-calendar")):
            code, _, head = self.ask("POST", "/api/logout", Sec_Fetch_Site="same-origin", **more)
            self.assertEqual(code, 200)
            self.assertRegex(head["Set-Cookie"], rf"^{name}=; .*Max-Age=0")
        self.assertEqual(self.status("POST", "/api/logout", Sec_Fetch_Site="cross-site"), 403)

    def test_over_https_only_the_cookie_that_sign_out_removes(self):
        cookie = f"calendar={self.server.cookie()}"
        self.assertEqual(self.status("GET", "/api/start", Cookie=cookie), 200)
        self.assertEqual(self.status("GET", "/api/start", Cookie=cookie, X_Forwarded_Proto="https"), 401)

    def test_the_page_knows_if_there_is_a_password(self):
        self.assertEqual(json.loads(self.ask("GET", "/api/login")[1]), {"needed": True})
        self.server.login = False
        answer = self.ask("GET", "/api/login", Host=f"127.0.0.1:{self.server.server_port}")
        self.assertEqual(json.loads(answer[1]), {"needed": False})

    def test_many_wrong_passwords(self):
        codes = [self.status("POST", "/api/login", {"password": "x"}, Sec_Fetch_Site="same-origin") for _ in range(7)]
        self.assertEqual(codes, [403] * 5 + [429] * 2)

    def test_a_wrong_password_is_in_the_log_without_the_password(self):
        with contextlib.redirect_stderr(io.StringIO()) as log:
            self.status("POST", "/api/login", {"password": "my other one"}, Sec_Fetch_Site="same-origin")
            self.status("POST", "/api/login", {"password": "a long password"}, Sec_Fetch_Site="same-origin")
        self.assertEqual(log.getvalue(), "a sign-in with a wrong password\n")

    def test_a_login_without_fields_is_a_wrong_password(self):
        self.assertEqual(self.status("POST", "/api/login", [], Sec_Fetch_Site="same-origin"), 403)
        (self.folder / "password").unlink()
        self.assertEqual(self.status("POST", "/api/login", [], Sec_Fetch_Site="same-origin"), 403)

    def test_a_new_password_ends_the_old_sessions(self):
        cookie = f"calendar={self.server.cookie()}"
        self.assertEqual(self.status("GET", "/api/start", Cookie=cookie), 200)
        (self.folder / "password").write_text(hash_of("another password"))
        self.assertEqual(self.status("GET", "/api/start", Cookie=cookie), 401)

    def test_a_new_password_ends_a_request_that_is_on_the_way(self):
        body = '{"name": "Thief", "right": "write"}'
        request = self.post_text("/api/keys", body).replace("\r\n", f"\r\nCookie: {self.cookie()['Cookie']}\r\n", 1)
        is_reading = threading.Event()
        read = serve.Handler._read

        def read_and_say_so(handler, size):
            is_reading.set()
            return read(handler, size)

        with (
            mock.patch.object(serve.Handler, "_read", read_and_say_so),
            socket.create_connection(self.server.server_address, timeout=5) as connection,
        ):
            connection.sendall(request[:-5].encode())
            self.assertTrue(is_reading.wait(5))
            (self.folder / "password").write_text(hash_of("another password"))
            connection.sendall(request[-5:].encode())
            self.assertIn(b"HTTP/1.1 401", connection.recv(65536))
        self.assertEqual(keys.all_keys(self.cal), [])

    def test_the_feed_needs_only_its_secret(self):
        secret = api.call(self.cal, "PUT", "/feed", None, {"on": True})["secret"]
        self.assertEqual(self.status("GET", f"/feed/{secret}.ics"), 200)
        self.assertEqual(self.status("GET", "/feed/x.ics"), 404)
        self.server.feed_only = True
        self.assertEqual(
            (self.status("GET", "/api/start"), self.status("GET", "/"), self.status("GET", f"/feed/{secret}.ics")),
            (404, 404, 200),
        )

    def test_without_a_login_only_this_machine(self):
        self.server.login = False
        self.assertEqual(self.status("GET", "/api/start"), 200)
        for name, status in (
            (f"evil.example:{self.server.server_port}", 403),
            ("evil.example", 403),
            ("evil.example:127.0.0.1", 403),
            ("127.0.0.1", 200),  # so asks a browser when the port is 80
            ("[::1]:9100", 200),
        ):
            self.assertEqual(self.status("GET", "/api/start", Host=name), status, name)

    def test_no_login_is_not_for_a_network(self):
        """The header "Host" is no lock: another computer can write 127.0.0.1 into it."""
        for host, is_good in (("127.0.0.1", True), ("0.0.0.0", False), ("192.0.2.1", False)):
            arguments = ["core.serve", "--no-login", "--host", host]
            stops = contextlib.nullcontext() if is_good else self.assertRaises(SystemExit)
            with mock.patch("sys.argv", arguments), mock.patch("sys.stderr"), stops:
                serve._arguments()

    def test_the_help_has_words_for_each_option_and_says_them_one_time(self):
        command = [sys.executable, "-m", "core.serve", "--help"]
        said = subprocess.run(command, capture_output=True, text=True, env={**os.environ, "COLUMNS": "200"}).stdout
        options = said.split("options:")[1]
        for flag, words in serve.FLAGS.items():
            self.assertRegex(options, rf"\n  {flag} +{re.escape(words)}\n")
            self.assertEqual(said.count(words), 1, flag)

    def test_a_stranger_gets_an_answer_and_no_room(self):
        """Before the sign-in the server reads only a small body, and nothing in a header or a body stops it."""
        self.assertEqual(self.status("GET", "/api/start", Cookie="calendar=99999999999.\u00e9"), 401)
        large = self.post_text("/api/login", '"' + "x" * 20_000 + '"')
        cookie = f"Cookie: calendar={self.server.cookie()}\r\nContent-Type"
        deep = self.post_text("/api/item", "[" * 200_000).replace("Content-Type", cookie, 1)
        for request in (large, deep):
            self.assertRegex(self.send(request), b"^HTTP/1.1 400")

    def test_the_body_of_a_refused_request_is_no_request(self):
        self.server.login = False
        hidden = self.post_text("/api/item", '{"title": "from another site"}')
        for path in ("/api/item", "/healthz", "/none", "/feed/x.ics"):
            for length in (None, "Transfer-Encoding: chunked"):
                answer = self.send(self.post_text(path, hidden, "cross-site", length))
                self.assertEqual(answer.count(b"HTTP/1.1 "), 1, (path, length))
                self.assertIn(b"Connection: close", answer)
        self.assertEqual(self.cal.tasks(), [])

    def test_one_connection_takes_more_than_one_write(self):
        self.server.login = False
        answer = self.send(self.post_text("/api/item", '{"title": "x"}') * 3)
        self.assertEqual(answer.count(b"HTTP/1.1 200"), 3)

    def test_a_length_below_zero_does_not_pass_the_limit(self):
        password = '{"password": "a long password"}'
        answer = self.send(self.post_text("/api/login", password, length="Content-Length: -1"))
        self.assertTrue(answer.startswith(b"HTTP/1.1 400"), answer[:40])

    def test_a_long_answer_is_packed_for_who_can_read_it(self):
        self.server.login = False
        for number in range(30):
            self.add(f"Task {number}", "2026-12-24T10:00")
        path = "/api/range?from=2026-12-21&to=2026-12-28"
        _, plain, head = self.ask("GET", path)
        self.assertNotIn("Content-Encoding", head)
        _, packed, head = self.ask("GET", path, Accept_Encoding="gzip, br")
        self.assertEqual(head["Content-Encoding"], "gzip")
        self.assertEqual(json.loads(gzip.decompress(packed))["blocks"], json.loads(plain)["blocks"])
        self.assertLess(len(packed) * 5, len(plain))
        _, _, head = self.ask("GET", "/healthz", Accept_Encoding="gzip")
        self.assertNotIn("Content-Encoding", head)

    def test_the_browser_keeps_a_file_whose_name_changes_with_it(self):
        web = self.folder / "web"
        (web / "assets").mkdir(parents=True)
        for name in ("index.html", "assets/index-abc.js"):
            (web / name).write_text("x")
        with mock.patch("core.serve.WEB", web):
            self.assertIn("immutable", self.ask("GET", "/assets/index-abc.js")[2]["Cache-Control"])
            self.assertEqual(self.ask("GET", "/")[2]["Cache-Control"], "no-cache")

    def test_no_way_out_of_the_folder(self):
        for path in ("/../core/serve.py", "/%2e%2e/%2e%2e/core/serve.py", "/..%2fcore/serve.py"):
            self.assertNotIn(b"scrypt", self.ask("GET", path)[1])

    def test_each_icon_that_the_page_names_is_there(self):
        # The server answers a missing file with the page, so a wrong name makes no fault.
        web = ROOT / "web"
        icons = json.loads((web / "public" / "manifest.webmanifest").read_text())["icons"]
        named = re.findall(r'href="/(icon[^"]*)"', (web / "index.html").read_text())
        self.assertEqual(len(named), 2)
        for name in named + [icon["src"] for icon in icons]:
            self.assertTrue((web / "public" / name).is_file(), name)

    def test_wrong_input(self):
        cookie = f"calendar={self.server.cookie()}"
        good = {"Cookie": cookie, "Sec_Fetch_Site": "same-origin"}
        self.assertEqual(self.status("POST", "/api/item", {"title": ""}, **good), 400)
        self.assertEqual(self.status("GET", "/api/range?from=1&to=2", **good), 400)
        self.assertEqual(self.status("GET", "/api/year?year=x", **good), 400)
        self.assertEqual(self.status("GET", "/api/none", **good), 404)


class Start(Case):
    def fault_of(self, *args, **environment):
        # -S: the time zones of a package are not found either.
        command = [sys.executable, "-S", "-m", "core.serve", "--no-login", *args]
        environment = {**os.environ, "PYTHONPATH": str(ROOT), **environment}
        ended = subprocess.run(command, env=environment, capture_output=True, text=True, timeout=60)
        self.assertEqual(ended.returncode, 1)
        return ended.stderr

    def test_a_fault_at_the_start_is_one_sentence(self):
        data = ["--data", str(self.folder / "data")]
        with socket.create_server(("127.0.0.1", 0)) as taken:
            port = str(taken.getsockname()[1])
            self.assertRegex(self.fault_of(*data, "--port", port), r"^The calendar cannot start: .*in use\n$")
        (self.folder / "file").touch()
        no_folder = str(self.folder / "file" / "data")
        self.assertRegex(self.fault_of("--data", no_folder), r"^The calendar cannot start: .*file/data'\n$")
        self.assertRegex(self.fault_of(*data, PYTHONTZPATH="/nothing"), r"^This computer has no time zones.*tzdata\n$")

    def test_a_password_without_a_terminal(self):
        command = [sys.executable, "-m", "core.serve", "--data", str(self.folder), "--set-password"]
        for lines, code, says in (
            ("a long password\n" * 2, 0, "Saved."),
            ("a long password\n", 1, "two times the same"),
            (f"{'x' * 201}\n" * 2, 1, "10 to 200 characters"),
        ):
            ended = subprocess.run(
                command, input=lines, capture_output=True, text=True, timeout=60, cwd=ROOT, start_new_session=True
            )
            self.assertEqual(ended.returncode, code, ended.stderr)
            self.assertIn(says, ended.stdout + ended.stderr)
            self.assertNotIn("Traceback", ended.stderr)

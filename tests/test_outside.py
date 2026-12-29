"""What comes from outside: layers, other servers, too much data, and the data of another version."""

import contextlib
import functools
import hashlib
import http.server
import json
import os
import pathlib
import socket
import sqlite3
import threading
import time
from datetime import date
from unittest import mock

from core import api, clock, ics, importer, layers, net, sample, store, tables
from core.clock import Wrong
from tests.base import Case
from tests.test_import import END, SAMPLE_BACKUP, START, ics_file


class Layers(Case):
    def test_nothing_in_a_file_stops_the_calendar(self):
        folder = self.folder / "layers"
        folder.mkdir()
        last_day = ("UID:1", "DTSTART;VALUE=DATE:99991231")
        week = ("UID:2", START, "DURATION:P1W")
        hour = ("UID:3", START, END)
        (folder / "a.ics").write_text(ics_file(last_day, week, hour))
        (folder / "b.ics").write_text(ics_file(hour))
        day = {"from": "2026-12-28", "to": "2026-12-29"}
        good = ics.events(ics_file(hour), date(2026, 12, 28), date(2026, 12, 29), self.zone)
        with mock.patch.object(ics, "events", side_effect=[TypeError(), good]):
            found = api.call(self.cal, "GET", "/range", day)
        self.assertEqual((len(found["blocks"]), found["layer_problems"]), (1, ["a: TypeError"]))
        self.assertEqual(len(api.call(self.cal, "GET", "/range", day)["blocks"]), 3)

    def test_repeats_that_take_too_long(self):
        """The first view stops soon. The next ones do not try again for some minutes."""
        folder = self.folder / "layers"
        folder.mkdir()
        slow = ("DTSTART;VALUE=DATE:19300101", "RRULE:FREQ=DAILY;COUNT=10000")
        (folder / "slow.ics").write_text(ics_file(*[slow] * 5000))
        day = date(2026, 12, 24), date(2026, 12, 25)
        with mock.patch.object(ics, "SECONDS_FOR_REPEATS", 0.2), mock.patch.dict(layers.too_slow):
            for longest in (5, 0.1):
                begin = time.monotonic()
                found, problems = layers.blocks(self.cal, *day)
                self.assertEqual((found, problems), ([], ["slow: its repeats take too long to count"]))
                self.assertLess(time.monotonic() - begin, longest)

    def test_a_file(self):
        folder = self.folder / "layers"
        folder.mkdir()
        dates = [
            {"date": "2026-12-24", "title": "The key ends"},
            {"date": "x"},
            {"start": "2026-12-24T09:00", "title": "Update"},
        ]
        (folder / "dates.json").write_text(json.dumps({"name": "Dates", "color": "red", "dates": dates}))
        (folder / "bad.json").write_text("{")
        found, problems = layers.blocks(self.cal, date(2026, 12, 24), date(2026, 12, 25))
        self.assertEqual(
            [(block["title"], block["color"], block["owner"], block["kind"]) for block in found],
            [("The key ends", "red", None, "layer"), ("Update", "red", None, "layer")],
        )
        no_day = "Dates: 1 of its dates cannot be read, or are too long. They are left out"
        self.assertEqual(problems, ["bad.json: JSONDecodeError", no_day])

    def test_an_office_calendar_with_odd_names_of_zones(self):
        folder = self.folder / "layers"
        folder.mkdir()
        zones = ('"(UTC-05:00) Eastern Time (US & Canada)"', "Customized Time Zone", '"Europe/Lisbon"', '"Broken')
        meetings = [(f"DTSTART;TZID={zone}:20261224T100000", f"SUMMARY:Meeting {n}") for n, zone in enumerate(zones)]
        meetings.append(("DTSTART;TZID=tzone://Microsoft/Custom:20261224T100000", "DTEND:20261224T120000"))
        (folder / "office.ics").write_text(ics_file(*meetings))
        found, problems = layers.blocks(self.cal, date(2026, 12, 24), date(2026, 12, 25))
        self.assertEqual(
            sorted((block["title"], block["start"][11:]) for block in found),
            [("Meeting 0", "10:00"), ("Meeting 1", "10:00"), ("Meeting 2", "12:00"), ("Meeting 3", "10:00")],
        )
        unknown = "(UTC-05:00) Eastern Time (US & Canada), Broken, Customized Time Zone"
        self.assertEqual(
            problems,
            [
                "office: 1 of its dates cannot be read, or are too long. They are left out",
                f"office: unknown time zone {unknown}, so it uses Europe/Athens",
            ],
        )

    def test_only_web_addresses(self):
        for bad in ("file:///etc/passwd", "ftp://x/y", "https://user:pass@host/x"):
            with self.assertRaises(Wrong):
                self.cal.set_settings({"layers": [{"name": "x", "url": bad}]}, "you")


FAIR = ics_file(("DTSTART;VALUE=DATE:20261224", "SUMMARY:Fair")).encode()


class Page(http.server.BaseHTTPRequestHandler):
    """A stand-in for the server of another calendar. /to?<address> leads there, /round?x leads to itself, and /large
    is too much."""

    def do_GET(self):
        self.server.got.append((self.path, dict(self.headers)))
        path, _, target = self.path.partition("?")
        body = b"x" * 5_000_000 if path == "/large" else FAIR
        self.send_response(302 if target else 200)
        if target:
            self.send_header("Location", "/round?x" if path == "/round" else target)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        with contextlib.suppress(OSError):  # the program does not read more than its limit
            self.wfile.write(body)

    def log_message(self, *args):
        pass


@contextlib.contextmanager
def slow_server(begin):
    """It sends the first bytes, and then one byte ten times a second, for ten seconds."""

    def answer():
        connection, _ = server.accept()
        with connection, contextlib.suppress(OSError):
            connection.sendall(begin)
            for _ in range(100):
                connection.sendall(b"a")
                time.sleep(0.1)

    with socket.create_server(("127.0.0.1", 0)) as server:
        threading.Thread(target=answer, daemon=True).start()
        yield server.getsockname()[1]


class Net(Case):
    """No request to a private address, unless you said that it is your own."""

    def setUp(self):
        super().setUp()
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page)
        self.server.got = []
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.here = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        super().tearDown()

    def test_what_is_private(self):
        for bad in (
            "127.0.0.1",
            "10.1.2.3",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "224.0.0.1",
            "::1",
            "::",
            "fe80::1",
            "fe80::1%eth0",
            "fd00::1",
            "::ffff:127.0.0.1",
            "::ffff:10.0.0.1",
            "::127.0.0.1",
            "::ffff:0:127.0.0.1",
            "fec0::1",
            "64:ff9b::7f00:1",
            "64:ff9b:1::7f00:1",
            "2001::1",
            "2002:7f00:1::",
            "ff02::1",
        ):
            self.assertFalse(net.is_public(bad), bad)
        for good in ("9.9.9.9", "2620:fe::fe"):
            self.assertTrue(net.is_public(good), good)

    def test_a_private_address_is_refused(self):
        for url in (
            self.here,
            f"http://localhost:{self.server.server_port}/",
            f"http://[::ffff:127.0.0.1]:{self.server.server_port}/",
            f"http://2130706433:{self.server.server_port}/",
        ):
            with self.assertRaises(Wrong, msg=url):
                net.ask(url)
        self.assertEqual(self.server.got, [])
        self.assertIn(b"Fair", net.ask(self.here + "/a.ics?", private=True))

    def test_a_redirect_gets_the_same_check(self):
        """You permitted the first server, and not where it leads. All names with .example are our server here."""
        ask_for_addresses = socket.getaddrinfo

        def getaddrinfo(host, port, *args, **more):
            return ask_for_addresses("127.0.0.1" if host.endswith(".example") else host, port, *args, **more)

        port = self.server.server_port
        own, other = f"http://own.example:{port}", f"http://other.example:{port}"
        with (
            mock.patch.object(net.socket, "getaddrinfo", getaddrinfo),
            mock.patch.object(net, "is_public", return_value=False),
        ):
            with self.assertRaises(Wrong):
                net.ask(f"{own}/to?{other}/", private=True, headers={"X-Key": "k"})
            self.assertEqual([path for path, _ in self.server.got], [f"/to?{other}/"])
            net.ask(f"{own}/to?/next", private=True, headers={"X-Key": "k"})
            self.assertEqual(["X-Key" in headers for _, headers in self.server.got], [True, True, False])
            with self.assertRaises(Wrong):
                net.ask(f"{own}/round?/round?x", private=True)

    def test_a_redirect_to_another_port_of_the_permitted_server(self):
        """Another program can be there: a router, a printer. Only its own https is the same server."""
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page) as other:
            other.got = []
            threading.Thread(target=other.serve_forever, daemon=True).start()
            there = f"http://127.0.0.1:{other.server_port}/restart?"
            with self.assertRaisesRegex(Wrong, f"127.0.0.1:{other.server_port} is in a private network"):
                net.ask(f"{self.here}/to?{there}", private=True)
            other.shutdown()
        self.assertEqual((len(self.server.got), other.got), (1, []))
        named = net.check(self.here)
        for address, is_same in (
            (f"{self.here}/other", True),
            ("https://127.0.0.1/", True),
            ("http://127.0.0.1/", False),
            ("https://127.0.0.1:8443/", False),
            ("https://localhost/", False),
        ):
            self.assertEqual(net._is_same_server(named, net.check(address)), is_same, address)

    def test_a_name_server_that_does_not_answer(self):
        answer = threading.Event()
        with mock.patch.object(net.socket, "getaddrinfo", lambda *_, **__: answer.wait(10)):
            begin = time.monotonic()
            with self.assertRaises(TimeoutError):
                net.ask("http://slow.example/", timeout=0.3)
            self.assertLess(time.monotonic() - begin, 3)
            answer.set()
        nobody = mock.patch.object(net.socket, "getaddrinfo", side_effect=socket.gaierror("no such name"))
        with nobody, self.assertRaises(socket.gaierror):
            net.ask("http://nowhere.example/")

    def test_the_answer_has_a_limit(self):
        with self.assertRaises(Wrong):
            net.ask(self.here + "/large", private=True)

    def test_a_server_that_sends_one_byte_after_the_other(self):
        """The whole request has an end, also when each byte comes in time."""
        beginnings = {
            "http": (
                b"HTTP/1.1 200 OK\r\nX: ",
                b"HTTP/1.1 200 OK\r\nContent-Length: 999\r\n\r\n",
                b"HTTP/1.1 200 OK\r\n\r\n",
            ),
            "https": (b"\x16\x03\x03\x3f\xff",),
        }
        for scheme, begins in beginnings.items():
            for begin in begins:
                with self.subTest(begin), slow_server(begin) as port:
                    started = time.monotonic()
                    with self.assertRaises(TimeoutError):
                        net.ask(f"{scheme}://127.0.0.1:{port}/", private=True, timeout=0.5)
                    self.assertLess(time.monotonic() - started, 3)

    def test_only_one_view_waits_for_a_slow_layer(self):
        day = date(2026, 12, 24), date(2026, 12, 25)
        ask_for_seconds = mock.patch.object(net, "ask", functools.partial(net.ask, timeout=3))
        with ask_for_seconds, slow_server(b"HTTP/1.1 200 OK\r\nX: ") as port:
            self.cal.set_settings(
                {"layers": [{"name": "Slow", "url": f"http://127.0.0.1:{port}/", "private": True}]}, "you"
            )
            first = threading.Thread(target=layers.blocks, args=(self.cal, *day))
            first.start()
            time.sleep(0.3)
            begin = time.monotonic()
            self.assertEqual(layers.blocks(self.cal, *day), ([], ["Slow: no answer yet"]))
            self.assertLess(time.monotonic() - begin, 1.5)
            self.assertTrue(first.is_alive())
            first.join()

    def test_a_layer_from_an_address(self):
        day = date(2026, 12, 24), date(2026, 12, 25)
        fairs = {"name": "Fairs", "url": self.here, "color": "teal"}
        self.cal.set_settings({"layers": [fairs]}, "you")
        found, problems = layers.blocks(self.cal, *day)
        self.assertEqual((found, len(problems)), ([], 1))
        self.assertIn("private network", problems[0])
        self.cal.set_settings({"layers": [{**fairs, "private": True}]}, "you")
        found, _ = layers.blocks(self.cal, *day)
        self.assertEqual([(block["title"], block["layer"]) for block in found], [("Fair", "Fairs")])

    def test_only_the_first_view_waits_for_another_server(self):
        day = date(2026, 12, 24), date(2026, 12, 25)
        self.cal.set_settings({"layers": [{"name": "Fairs", "url": self.here, "private": True}]}, "you")
        asked, answers = threading.Semaphore(0), threading.Event()

        def ask(*_, **__):
            asked.release()
            answers.wait(10)
            return FAIR

        answers.set()
        with mock.patch.object(net, "ask", ask), mock.patch.object(layers, "FRESH_SECONDS", 0):
            first = layers.blocks(self.cal, *day)
            answers.clear()
            began = time.monotonic()
            self.assertEqual(layers.blocks(self.cal, *day), first)
            self.assertLess(time.monotonic() - began, 5)
            answers.set()
            self.assertTrue(asked.acquire(timeout=5) and asked.acquire(timeout=5), "it asks for a new copy")


class Limits(Case):
    def test_number_of_items(self):
        with mock.patch.dict("core.lists.MOST", {"item": 2, "list": 2, "habit": 1}):
            self.add("a")
            self.add("b")
            self.habit("h")
            for one_more in (
                lambda: self.add("c"),
                lambda: self.habit("i"),
                lambda: importer.run(self.cal, SAMPLE_BACKUP, "you"),
                lambda: [self.cal.put_simple("list", {"name": str(n)}, "you") for n in range(3)],
            ):
                with self.assertRaises(Wrong):
                    one_more()

    def test_a_repeat_without_an_end(self):
        """100 years of each day: a week comes as fast as always, and a question for all of it is refused."""
        for number in range(20):
            self.add(f"Daily {number}", "1990-01-01T09:00", 15, rrule="FREQ=DAILY")
        begin = time.monotonic()
        self.assertEqual(len(self.starts("2026-12-24", "2026-12-31")), 140)
        self.assertLess(time.monotonic() - begin, 2)
        with self.assertRaises(Wrong):
            self.cal.range("1990-01-01", "2090-01-01")

    def test_a_repeat_that_never_comes(self):
        with self.assertRaises(Wrong):
            self.add("x", "2026-12-24", rrule="FREQ=SECONDLY")
        begin = time.monotonic()
        self.add("x", "2026-01-01", rrule="FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30")
        self.starts("2027-01-01", "2027-02-01")
        self.assertLess(time.monotonic() - begin, 2)


OLD_DATA = """
CREATE TABLE item (
    id TEXT PRIMARY KEY, kind TEXT, title TEXT, list_id TEXT, state TEXT, priority INTEGER, tags TEXT,
    all_day INTEGER, ord INTEGER
);
INSERT INTO item VALUES ('a', 'task', 'Old task', 'inbox', 'open', 0, '[]', 0, 1);
CREATE TABLE list (id TEXT PRIMARY KEY, name TEXT, color TEXT, ord INTEGER, agent TEXT);
INSERT INTO list VALUES ('inbox', 'Inbox', 'blue', 0, 'propose');
"""


class New(Case):
    def test_the_first_requests_of_a_page_come_together(self):
        def open_new(path, start, problems):
            start.wait()
            try:
                type(self.cal)(path).start()
            except sqlite3.OperationalError as problem:
                problems.append(problem)

        problems = []
        for n in range(40):
            given = (self.folder / f"new-{n}.db", threading.Barrier(6), problems)
            threads = [threading.Thread(target=open_new, args=given) for _ in range(6)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
        self.assertEqual(problems, [])


class Upgrade(Case):
    def test_older_data(self):
        """Data without a version number and without some columns: all of it stays, and a copy is made first."""
        path = self.folder / "old.db"
        db = sqlite3.connect(path)
        db.executescript(OLD_DATA)
        db.close()
        cal = type(self.cal)(path)
        self.assertEqual([task["title"] for task in cal.tasks()], ["Old task"])
        cal.change("a", {"note": "new column"}, "you")
        copy = self.folder / f"old-before-{store.VERSION}.db"
        with contextlib.closing(sqlite3.connect(copy)) as db:
            self.assertEqual(db.execute("SELECT title FROM item").fetchall(), [("Old task",)])
        self.assertEqual(os.stat(copy).st_mode & 0o77, 0)
        self.assertFalse(list(self.folder.glob("data-before*")))  # new data needs no copy

    def test_an_upgrade_that_stops_in_the_middle_starts_again(self):
        path = self.folder / "old.db"
        copy = self.folder / f"old-before-{store.VERSION}.db"
        with contextlib.closing(sqlite3.connect(path)) as db:
            db.executescript(OLD_DATA)
        for stop in ("os.replace", "re.sub"):  # after the copy has its data, and after the first new columns
            with mock.patch(f"core.tables.{stop}", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
                store.Store(path)
            with contextlib.closing(sqlite3.connect(path)) as db:
                self.assertEqual(len(db.execute("PRAGMA table_info(item)").fetchall()), 9)
            self.assertEqual(copy.exists(), stop != "os.replace")
        self.assertEqual([task["title"] for task in type(self.cal)(path).tasks()], ["Old task"])
        with contextlib.closing(sqlite3.connect(copy)) as db:
            self.assertEqual(db.execute("SELECT title FROM item").fetchall(), [("Old task",)])

    def older(self, path):
        """The same data in the form before this one, as after a way back to an older version."""
        with contextlib.closing(sqlite3.connect(path)) as db:
            db.execute(f"PRAGMA user_version = {store.VERSION - 1}")

    def titles_in(self, path):
        with contextlib.closing(sqlite3.connect(path)) as db:
            return [title for (title,) in db.execute("SELECT title FROM item ORDER BY title")]

    def test_the_second_upgrade_makes_a_copy_too(self):
        """An upgrade, back to the older version, some weeks of work, and the upgrade again."""
        path, copy = self.folder / "data.db", self.folder / f"data-before-{store.VERSION}.db"
        for title in ("The first week", "Weeks later"):
            self.add(title)
            self.older(path)
            type(self.cal)(path)
        self.assertEqual(self.titles_in(copy), ["The first week", "Weeks later"])
        self.assertEqual(os.stat(copy).st_mode & 0o777, 0o600)

    def test_a_link_in_the_place_of_the_copy(self):
        """A program that sees only this folder can put a link into it. The copy does not go through the link."""
        path, copy = self.folder / "data.db", self.folder / f"data-before-{store.VERSION}.db"
        other = self.folder / "another-program"
        other.write_text("its own data")
        self.add("Mine")
        for name in (copy, f"{copy}.part"):
            pathlib.Path(name).symlink_to(other)
        self.older(path)
        type(self.cal)(path)
        self.assertEqual(other.read_text(), "its own data")
        self.assertFalse(copy.is_symlink())
        self.assertEqual(self.titles_in(copy), ["Mine"])

    def test_a_link_in_the_place_of_the_data(self):
        for name in ("new.db", "new.db-wal", "new.db-shm"):
            link = self.folder / name
            link.symlink_to(self.folder / "another-program")
            with self.assertRaisesRegex(Wrong, f"{name} is a link"):
                type(self.cal)(self.folder / "new.db")
            link.unlink()
        self.assertFalse((self.folder / "another-program").exists())

    def test_undo_of_a_change_from_before_the_upgrade(self):
        key = self.add("Poster")
        self.cal.change(key, {"title": "Paper"}, "you")
        with contextlib.closing(sqlite3.connect(self.cal.store.path)) as db:
            db.execute("UPDATE change SET rows = replace(rows, ', \"special\": null', '')")  # as if it did not know it
            db.commit()
        change = self.cal.store.changes()[0]
        with self.cal.store.open() as db:
            self.assertNotIn(
                "special", db.execute("SELECT rows FROM change WHERE id = ?", (change["id"],)).fetchone()[0]
            )
        self.cal.store.undo(change["id"], "you")
        self.assertEqual(self.cal.item(key)["title"], "Poster")

    def test_a_new_form_of_the_tables_needs_a_new_number(self):
        form = json.dumps([tables.TABLES, tables.NOTES, tables.CHANGE_TABLE, tables.GOOGLE_TABLE, tables.INDEXED])
        known = {3: "adfcee2eff46"}
        self.assertEqual(hashlib.sha256(form.encode()).hexdigest()[:12], known[tables.VERSION])

    def test_newer_data_is_refused_and_not_touched(self):
        self.add("Keep me")
        db = sqlite3.connect(self.folder / "data.db")
        db.execute(f"PRAGMA user_version = {store.VERSION + 1}")
        db.close()
        with self.assertRaisesRegex(Wrong, "newer version"):
            type(self.cal)(self.folder / "data.db")
        with self.assertRaisesRegex(Wrong, "newer version"):  # a program that was open before the upgrade
            self.add("Lost")
        self.assertEqual([task["title"] for task in self.cal.tasks()], ["Keep me"])


class Sample(Case):
    def test_sample(self):
        self.assertTrue(sample.fill(self.cal))
        self.assertFalse(sample.fill(self.cal))
        self.assertEqual(len(sample.proposal(self.cal)["lines"]), 4)
        self.assertGreater(len(self.cal.range("2026-12-21", "2026-12-28")["blocks"]), 20)

    def test_files_are_private(self):
        self.assertEqual(os.stat(self.cal.store.path).st_mode & 0o777, 0o600)
        self.assertEqual(clock.wall(self.cal.now()), "2026-12-23T10:00")

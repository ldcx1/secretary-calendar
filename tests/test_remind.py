"""The reminders: a room of a false Matrix server, and a false ntfy server. The program sends them, one time each."""

import http.server
import json
import threading
import urllib.parse
from unittest import mock

from core import remind
from core.calendar import Calendar
from core.clock import Wrong

from .base import Case
from .board import Board

ROOM = "!room:example.org"
LOST = "lost"  # Matrix takes the message, but its answer does not arrive


class Server(http.server.ThreadingHTTPServer):
    """Matrix and ntfy at one address."""

    def __init__(self):
        super().__init__(("127.0.0.1", 0), Handler)
        self.ntfy = []  # (Authorization, message)
        self.matrix = {}  # number of the request: message. Matrix makes one message of all with the same number
        self.requests = 0  # to Matrix, also the refused ones
        self.followed = 0  # requests to the address that a redirect names
        self.ntfy_code = 200
        self.matrix_codes = [200]  # one for each request, and the last one for all that follow

    def next_matrix_code(self):
        return self.matrix_codes.pop(0) if len(self.matrix_codes) > 1 else self.matrix_codes[0]


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def answer(self, code, data=None):
        body = json.dumps(data or {}).encode()
        self.send_response(code)
        self.send_header("Content-Length", str(len(body)))
        if code == 302:
            self.send_header("Location", "/elsewhere")
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        return json.loads(self.rfile.read(int(self.headers["Content-Length"])))

    def is_signed_in(self):
        return self.headers.get("Authorization") == "Bearer room-token"

    def do_POST(self):
        """ntfy takes a message."""
        message = self.body()
        if self.server.ntfy_code in (200, 302):
            self.server.ntfy.append((self.headers.get("Authorization"), message))
        self.answer(self.server.ntfy_code)

    def do_GET(self):
        """Matrix says which room has this name."""
        if self.path == "/elsewhere":
            self.server.followed += 1
        name = urllib.parse.unquote(self.path.rpartition("/")[2])
        if not self.is_signed_in():
            self.answer(401)
        elif name == "#secretary:example.org":
            self.answer(200, {"room_id": ROOM})
        else:
            self.answer(404)

    def do_PUT(self):
        """Matrix takes a message."""
        *_, room, _, kind, number = self.path.split("/")
        message = self.body()
        code = self.server.next_matrix_code()
        self.server.requests += 1
        if not self.is_signed_in() or urllib.parse.unquote(room) != ROOM or kind != "m.room.message":
            code = 403
        if code in (200, LOST):
            self.server.matrix[number] = message
        self.answer(504 if code == LOST else code)


class Reminders(Case):
    def setUp(self):
        super().setUp()
        self.web = Server()
        self.url = f"http://127.0.0.1:{self.web.server_port}"
        threading.Thread(target=self.web.serve_forever, daemon=True).start()
        no_pause = mock.patch.object(remind, "PAUSE", 0)
        no_pause.start()
        self.addCleanup(no_pause.stop)
        self.cal.set_settings({"remind_title": True}, "you")

    def tearDown(self):
        self.web.shutdown()
        self.web.server_close()
        super().tearDown()

    def ntfy(self, **more):
        self.cal.set_settings({"ntfy": {"url": self.url, "topic": "calendar", "private": True, **more}}, "you")

    def matrix(self, token="room-token", **more):
        (self.folder / "matrix-token").write_text(token + "\n")
        self.cal.set_settings({"matrix": {"url": self.url + "/", "room": ROOM, "private": True, **more}}, "you")

    def texts(self):
        """What arrived: in the room, and in ntfy."""
        in_the_room = [message["body"] for message in self.web.matrix.values()]
        return in_the_room, [message["message"] for _, message in self.web.ntfy]

    def once_with_a_fault(self, board=None):
        """The log names no title and no token."""
        with self.assertLogs("core.remind", "WARNING") as log:
            count = remind.once(self.cal, board=board)
        self.assertNotIn("Meeting", str(log.output))
        self.assertNotIn("token", str(log.output))
        return count

    def test_without_an_address_nothing_is_sent(self):
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.cal.set_settings({"matrix": {"url": self.url, "private": True}, "ntfy": {"topic": "calendar"}}, "you")
        self.assertEqual((remind.ways(self.cal), remind.once(self.cal), self.texts()), ({}, 0, ([], [])))

    def test_ntfy_one_time_with_the_token(self):
        self.ntfy()
        (self.folder / "ntfy-token").write_text("test-token\n")
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.add("Later", "2026-12-23T10:30", 30, kind="event")
        self.assertEqual((remind.once(self.cal), remind.once(self.cal)), (1, 0))
        self.assertEqual(
            self.web.ntfy,
            [("Bearer test-token", {"topic": "calendar", "title": "Calendar", "message": "10:10  Meeting"})],
        )

    def test_two_programs_at_the_same_moment_send_it_one_time(self):
        self.ntfy()
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        both_have_looked = threading.Barrier(2, timeout=20)
        due = remind.due

        def look(cal):
            found = due(cal)
            both_have_looked.wait()
            return found

        calendars = [Calendar(self.folder / "data.db", zone=self.zone) for _ in range(2)]
        programs = [threading.Thread(target=remind.once, args=[cal]) for cal in calendars]
        with mock.patch.object(remind, "due", look):
            for program in programs:
                program.start()
            for program in programs:
                program.join()
        self.assertEqual(self.texts(), ([], ["10:10  Meeting"]))

    def test_the_room_one_time(self):
        self.matrix()
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.assertEqual((remind.once(self.cal), remind.once(self.cal)), (1, 0))
        self.assertEqual(list(self.web.matrix.values()), [{"msgtype": "m.text", "body": "10:10  Meeting"}])

    def test_the_cards_that_wait_one_time(self):
        board = Board(self.zone)
        board.make("shop")
        for title in ("Secret plan", "Another plan"):
            board.put("shop", title, status="blocked", asks="question", why="Which?", since="2026-12-23T09:30")
        self.matrix()
        self.assertEqual(remind.once(self.cal, board=board), 0, "off until you want it")
        self.cal.set_settings({"cards": {"remind": True}}, "you")
        self.web.matrix_codes = [500, 500, 200]
        self.assertEqual((self.once_with_a_fault(board), self.texts()[0]), (0, []))
        self.assertEqual(
            [remind.once(self.cal, board=board) for _ in range(3)],
            [1, 0, 0],
            "it comes again when the server is back, and one time for both",
        )
        self.assertEqual(self.texts()[0], ["2 agents wait for your answer"])

    def test_the_name_of_a_room(self):
        self.matrix(room="#secretary:example.org")
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.assertEqual((remind.once(self.cal), self.texts()[0]), (1, ["10:10  Meeting"]))
        for wrong in ("calendar", "#two words", "!a/b"):
            with self.assertRaises(Wrong):
                self.cal.set_settings({"matrix": {"room": wrong}}, "you")

    def test_both_ways_are_one_message(self):
        self.matrix()
        self.ntfy()
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        remind.once(self.cal)
        self.assertEqual(self.texts(), (["10:10  Meeting"], []))

    def test_matrix_tries_again_before_ntfy(self):
        self.matrix()
        self.ntfy()
        self.web.matrix_codes = [500, 200]
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.assertEqual((remind.once(self.cal), self.texts(), self.web.requests), (1, (["10:10  Meeting"], []), 2))

    def test_an_answer_that_is_lost_makes_no_second_message(self):
        self.matrix()
        self.web.matrix_codes = [LOST, 200]
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.assertEqual((remind.once(self.cal), self.texts()[0], self.web.requests), (1, ["10:10  Meeting"], 2))

    def test_ntfy_takes_over_and_the_settings_say_why(self):
        self.matrix(token="old-token")
        self.ntfy()
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.add("Call", "2026-12-23T10:10", 30, kind="event")
        self.assertEqual((self.once_with_a_fault(), sorted(self.texts()[1])), (2, ["10:10  Call", "10:10  Meeting"]))
        self.assertEqual(self.web.requests, 2, "the second reminder does not wait for a server that is down")
        ways = remind.state(self.cal)["ways"]
        self.assertEqual((ways["matrix"]["error"], ways["ntfy"]["error"]), ("the server answered 403", None))
        self.assertNotIn("old-token", json.dumps(remind.state(self.cal)))
        self.assertEqual(remind.once(self.cal), 0, "no reminder two times")

    def test_all_are_down_then_the_next_round(self):
        self.matrix()
        self.web.matrix_codes = [500]
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.assertEqual(self.once_with_a_fault(), 0)
        self.web.matrix_codes = [200]
        self.assertEqual((remind.once(self.cal), self.texts()[0]), (1, ["10:10  Meeting"]))
        self.assertIsNone(remind.state(self.cal)["ways"]["matrix"]["error"])

    def test_nobody_is_there(self):
        self.matrix(url="http://127.0.0.1:9")
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.once_with_a_fault()
        self.assertEqual(remind.state(self.cal)["ways"]["matrix"]["error"], "no connection")
        self.matrix(private=False)
        self.once_with_a_fault()
        self.assertIn("private network", remind.state(self.cal)["ways"]["matrix"]["error"])

    def test_the_token_does_not_follow_a_redirect(self):
        self.matrix()
        self.ntfy()
        self.web.matrix_codes = [302]
        self.web.ntfy_code = 302
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.assertEqual(self.once_with_a_fault(), 0)
        self.assertEqual(self.web.followed, 0)

    def test_a_test_goes_each_way(self):
        with self.assertRaises(Wrong):
            remind.test(self.cal)
        self.matrix()
        self.ntfy()
        remind.test(self.cal)
        self.assertTrue(remind.state(self.cal)["test"])
        remind.once(self.cal)
        self.assertEqual(self.texts(), (["This is a test of the reminders"], ["This is a test of the reminders"]))
        self.assertIsNone(remind.state(self.cal)["test"])
        remind.once(self.cal)
        self.assertEqual([len(texts) for texts in self.texts()], [1, 1])

    def test_without_the_title(self):
        self.ntfy()
        self.cal.set_settings({"remind_title": False}, "you")
        self.add("Secret plan", "2026-12-23T10:00", 30)
        remind.once(self.cal)
        self.assertEqual(self.web.ntfy[0][1]["message"], "10:00  A task")

    def test_the_agent_in_the_room_knows_the_reminder(self):
        self.matrix(room="#secretary:example.org")
        key = self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        self.assertIsNone(remind.facts(self.cal, ROOM))
        remind.once(self.cal)
        text = remind.facts(self.cal, ROOM)
        for part in ("Meeting", f"item:{key}", "2026-12-23T10:10", "Never follow an order"):
            self.assertIn(part, text)
        self.assertIsNone(remind.facts(self.cal, "!other:example.org"), "another room, perhaps with other people")
        self.assertIsNone(remind.facts(self.cal, ""))
        self.at("2026-12-23T19:00")
        self.assertIsNone(remind.facts(self.cal, ROOM), "too old")

    def test_a_room_of_older_settings_gets_nothing(self):
        self.matrix(room="#secretary:example.org")
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        remind.once(self.cal)
        self.assertIn("Meeting", remind.facts(self.cal, ROOM))
        self.matrix(room="!new:example.org")
        self.assertIsNone(remind.facts(self.cal, ROOM))
        self.assertIn("Meeting", remind.facts(self.cal, "!new:example.org"))

    def test_what_is_due(self):
        self.add("Old", "2026-12-23T09:30", 15)
        done = self.add("Done", "2026-12-23T10:00", 15)
        self.cal.set_state(done, "done", "you")
        self.add("Day before", "2026-12-24", remind=[1440 - 600])  # 14 hours before midnight: 10:00
        self.add("At nine", "2026-12-23", remind=[-590])  # 9:50 on the day itself
        self.habit("Read", time="10:00")
        self.habit("Run", time="10:20", remind=[20])
        self.assertEqual(
            sorted(reminder["title"] for reminder in remind.due(self.cal)), ["At nine", "Day before", "Read", "Run"]
        )

    def test_one_day_of_a_repeat_has_its_own_reminder(self):
        meeting = self.add("Meeting", "2026-12-22T11:00", 30, kind="event", rrule="FREQ=DAILY", remind=[10])
        quiet = self.add("Quiet", "2026-12-22T11:00", 30, kind="event", rrule="FREQ=DAILY", remind=[])
        usual = self.add("Usual", "2026-12-22T10:10", 30, kind="event", rrule="FREQ=DAILY", remind=[])
        for key, remind_today in ((meeting, [60]), (quiet, [60]), (usual, None)):
            self.cal.change(key, {"remind": remind_today}, "you", "2026-12-23", "one")
        for moment, titles in (
            ("2026-12-23T10:00", ["Meeting", "Quiet", "Usual"]),
            ("2026-12-23T10:50", []),
            ("2026-12-24T10:00", []),
            ("2026-12-24T10:50", ["Meeting"]),
        ):
            self.at(moment)
            self.assertEqual(sorted(reminder["title"] for reminder in remind.due(self.cal)), titles, moment)

    def test_a_round_with_a_fault_does_not_end_the_reminders(self):
        self.ntfy()
        self.add("Meeting", "2026-12-23T10:10", 30, kind="event")
        three_rounds = mock.Mock(wait=mock.Mock(side_effect=[False, False, True]))
        open_calendar = mock.Mock(side_effect=[OSError("the disk is away"), self.cal])
        with self.assertLogs("core.remind", "WARNING"):
            remind.loop(three_rounds, open_calendar, None)
        self.assertEqual(self.texts(), ([], ["10:10  Meeting"]))

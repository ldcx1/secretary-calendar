"""What a stranger can send to the small web server without a sign-in: large, slow and doubtful requests."""

import socket
import struct
import threading
import time
from unittest import mock

from core import serve, serve_head, tools
from tests.web import Web

HOST = "Host: 127.0.0.1\r\n"


def as_text(connection):
    try:
        return b"".join(iter(lambda: connection.recv(65536), b"")).decode()
    except ConnectionError:  # the server ends the line before it read all of it
        return ""


class Head(Web):
    def connect(self):
        return socket.create_connection(self.server.server_address, timeout=5)

    def test_all_headers_together_have_a_limit(self):
        good = "X: " + "x" * 9_000 + "\r\n"
        self.assertIn(b"HTTP/1.1 200", self.send(f"GET /healthz HTTP/1.1\r\n{HOST}{good * 3}\r\n"))
        with self.connect() as connection:  # it has no end, and each line is as long as Python permits
            connection.sendall(f"GET /healthz HTTP/1.1\r\n{HOST}".encode())
            for _ in range(20):
                try:
                    connection.sendall(b"X: " + b"x" * 65_000 + b"\r\n")
                    time.sleep(0.01)
                except ConnectionError:
                    break
            else:
                self.fail("the server took 1.3 MB of headers")
        self.assertIn(b"HTTP/1.1 431", self.send(f"GET /healthz HTTP/1.1\r\n{HOST}{good * 4}\r\n"))

    def test_the_headers_have_an_end_in_time(self):
        with self.log() as log, mock.patch.object(serve_head, "SECONDS_FOR_A_HEAD", 0.3), self.connect() as connection:
            connection.sendall(f"GET /healthz HTTP/1.1\r\n{HOST}X: ".encode())
            begin = time.monotonic()
            stop = threading.Event()
            sender = threading.Thread(target=self.drip, args=(connection, stop))
            sender.start()
            self.assertEqual(as_text(connection), "")
            stop.set()
            sender.join()
            self.assertLess(time.monotonic() - begin, 3)
        self.assertEqual(log.getvalue(), "")

    def drip(self, connection, stop):
        while not stop.wait(0.05):
            try:
                connection.sendall(b"x")
            except OSError:
                return

    def test_a_quiet_browser_keeps_its_connection(self):
        """The time begins with the first byte, and not when the answer before it ends."""
        request = f"GET /healthz HTTP/1.1\r\n{HOST}\r\n".encode()
        with mock.patch.object(serve_head, "SECONDS_FOR_A_HEAD", 0.2), self.connect() as connection:
            for _ in range(2):
                connection.sendall(request)
                answer = b""
                while not answer.endswith(b"ok"):
                    answer += connection.recv(65536) or self.fail("the server ended the connection")
                time.sleep(0.3)

    def test_a_request_that_two_programs_can_read_in_two_ways(self):
        """A proxy that reads it in the other way lets the hidden request pass."""
        self.server.login = False
        hidden = self.post_text("/api/item", '{"title": "hidden"}')
        length = f"Content-Length: {len(hidden)}"
        for lines in (
            f"Content-Length: 0\r\n{length}",
            f"{length}\r\nContent-Length: 0",
            "Content-Length: 0_0",
            "Content-Length: +0",
            "Content-Length: ",
            f"Bad Name: x\r\n{length}",
            f"Content-Length : 0\r\n{length}",
            f"X: a\rContent-Length: 0\r\n{length}",
            f"X: a\r\n Content-Length: 0\r\n{length}",
            f"no colon\r\n{length}",
        ):
            for path in ("/api/login", "/healthz"):
                answer = self.send(self.post_text(path, hidden, length=lines))
                self.assertEqual(answer.count(b"HTTP/1.1 "), 1, lines)
                self.assertRegex(answer, b"^HTTP/1.1 400", lines)
                self.assertIn(b"Connection: close", answer)
        self.assertEqual(self.cal.tasks(), [])

    def test_a_header_that_decides_stands_there_one_time(self):
        key = self.key("read")["Authorization"]
        for name, first, second in (
            ("Authorization", "Basic dXNlcjpwYXNz", key),
            ("Mcp-Name", "calendar_show", "calendar_change"),
            ("Host", "127.0.0.1", "other.example"),
        ):
            answer = self.send(f"GET /healthz HTTP/1.1\r\n{name}: {first}\r\n{name}: {second}\r\n\r\n")
            self.assertRegex(answer, b"^HTTP/1.1 400")
            self.assertIn(f"the header {name} stands there two times", answer.decode())


class Body(Web):
    def test_a_body_in_pieces_is_refused_and_not_read_as_an_empty_one(self):
        self.server.login = False
        task_id = self.add("Bread")
        piece = '{"title": "Milk"}'
        body = f"{len(piece):x}\r\n{piece}\r\n0\r\n\r\n"
        for path in (f"/api/item/{task_id}/copy", "/api/tasks", "/api/login"):
            answer = self.send(self.post_text(path, body, length="Transfer-Encoding: chunked"))
            self.assertRegex(answer, b"^HTTP/1.1 411 ")
            self.assertIn(b"Content-Length", answer.splitlines()[-1])
        self.assertEqual(len(self.cal.tasks()), 1)


class Log(Web):
    """The log can lie on the disk of the data. A stranger must not be able to fill it."""

    def test_a_name_that_no_disk_can_have_is_the_page(self):
        with self.log() as log:
            page = self.ask("GET", "/")[:2]
            for path in ("/" + "B" * 20_000, "/assets/" + "B" * 300, "/" + "b/" * 5_000):
                self.assertEqual(self.ask("GET", path)[:2], page)
        self.assertNotIn("Traceback", log.getvalue())

    def test_a_client_that_hangs_up_is_not_in_the_log(self):
        def large_answer(handler, path):
            handler.out(200, b"x" * 20_000_000, "text/plain")

        with self.log() as log, mock.patch.object(serve.Handler, "file", large_answer):
            for request in (
                "GET /assets/x",
                f"GET /{'b' * 40_000}",
                "nonsense\r\n\r\n",
                f"GET / HTTP/1.1\r\n{HOST}\r\n",
            ):
                for _ in range(3):
                    self.hang_up_after(request)
            time.sleep(0.5)
        self.assertEqual(log.getvalue(), "")

    def hang_up_after(self, request):
        connection = socket.create_connection(self.server.server_address, timeout=5)
        connection.sendall(request.encode())
        time.sleep(0.02)
        at_once = struct.pack("ii", 1, 0)
        connection.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, at_once)
        connection.close()

    def test_the_same_fault_many_times(self):
        with (
            self.log() as log,
            mock.patch.object(serve.Handler, "file", side_effect=RuntimeError("a bug")),
        ):
            for _ in range(serve.MOST_FAULTS_IN_THE_LOG + 5):
                self.assertEqual(self.status("GET", "/"), 500)
        self.assertLessEqual(log.getvalue().count("Traceback"), serve.MOST_FAULTS_IN_THE_LOG)

    def test_a_program_that_asks_the_same_wrong_thing_again_and_again(self):
        self.keys = {"write": self.key("write")}
        wrong = {"title": "x", "remind": 5}
        with self.log() as log, mock.patch.object(tools, "run", side_effect=KeyError("a bug")):
            for _ in range(serve.MOST_FAULTS_IN_THE_LOG):
                self.assertEqual(self.status("POST", "/api/item", wrong, **self.keys["write"]), 400)
                self.assertTrue(self.mcp("write", "tools/call", name="calendar_show", arguments={})["isError"])
        self.assertEqual(log.getvalue().count("Traceback"), serve.MOST_FAULTS_IN_THE_LOG)

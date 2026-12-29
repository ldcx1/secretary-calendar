"""The keys of other programs: how they come in, what they never show, and how they end."""

import itertools
import json
import re
import socket
import threading
import time
from unittest import mock

from core import api, keys, propose, serve, serve_programs
from core.clock import Wrong
from tests.web import Web


class Keys(Web):
    def make(self, name="Watch", right="propose"):
        answer = self.ask(
            "POST", "/api/keys", {"name": name, "right": right}, **self.cookie(), Sec_Fetch_Site="same-origin"
        )
        return json.loads(answer[1])

    def with_key(self, text, scheme="Bearer"):
        return {"Authorization": f"{scheme} {text}"}

    def test_the_text_is_shown_one_time_and_stored_nowhere(self):
        made = self.make()
        self.assertRegex(made["key"], r"^cal_[\w-]{43}$")
        listed = self.ask("GET", "/api/keys", **self.cookie())[1].decode()
        self.assertNotIn(made["key"], listed)
        self.assertNotIn("hash", listed)
        for file in self.folder.iterdir():
            self.assertNotIn(made["key"].encode(), file.read_bytes(), file)
            self.assertNotIn(made["key"].removeprefix("cal_").encode(), file.read_bytes(), file)
        self.assertNotIn(made["key"], json.dumps(self.cal.store.changes()))
        self.assertEqual(self.cal.store.changes()[0]["title"], "New key: Watch (propose)")

    def test_a_key_needs_no_cookie_and_ignores_it(self):
        text = self.make(right="read")["key"]
        self.assertEqual(self.status("GET", "/api/start", **self.with_key(text)), 200)
        self.assertEqual(self.status("GET", "/api/start", **self.with_key(text, "bearer")), 200)
        both = {**self.cookie(), **self.with_key(text), "Sec_Fetch_Site": "same-origin"}
        self.assertEqual(self.status("PUT", "/api/settings", {"clock": 12}, **both), 403)
        self.assertEqual(self.status("GET", "/api/start", **self.cookie(), **self.with_key("cal_wrong")), 401)

    def test_the_header_of_a_proxy_is_no_key(self):
        """A proxy with its own password sends its header to the calendar too."""
        for header in ("Basic dXNlcjpwYXNz", "Bearer eyJhbGciOi", ""):
            self.assertEqual(self.status("GET", "/api/start", **self.cookie(), Authorization=header), 200, header)
            self.assertEqual(self.status("GET", "/api/start", Authorization=header), 401, header)

    def test_a_key_in_a_wrong_form(self):
        """Without a password, a request without a key is one of the person, and the program must not think that its key
        works."""
        text = self.make()["key"]
        self.server.login = False
        for header in (
            text,
            f"Token {text}",
            f'Bearer "{text}"',
            f"Bearer: {text}",
            f"Bearer\t{text}",
            "Bearer\tcal_x",
        ):
            for path in ("/api/start", "/mcp", "/start"):
                code, body, _ = self.ask("GET" if path != "/mcp" else "POST", path, Authorization=header)
                self.assertEqual((code, json.loads(body)["error"]), (401, serve_programs.HOW_TO_SEND_A_KEY), header)

    def test_a_key_in_another_header(self):
        """With the cookie, or without a password, the request would be one of the person."""
        text = self.make()["key"]
        for has_login, cookie in ((True, self.cookie()), (False, {})):
            self.server.login = has_login
            for name, value in (("X-API-Key", text), ("X_Auth_Token", f"Bearer {text}"), ("Api_Key", "cal_x")):
                for more in ({}, self.with_key(text)):
                    code, body, _ = self.ask("GET", "/api/start", **cookie, **{name: value}, **more)
                    self.assertEqual((code, json.loads(body)["error"]), (401, serve_programs.HOW_TO_SEND_A_KEY), name)
            for name in ("Cookie", "User_Agent"):
                more = {**cookie, name: "; ".join([*cookie.values(), "cal_other=1"])}
                self.assertEqual(self.status("GET", "/api/start", **more), 200, name)

    def test_a_key_in_the_address(self):
        """Each proxy writes the address into its log. So it is refused, also when the header has the key too."""
        text = self.make()["key"]
        asked = [("GET", "/api/start"), ("GET", "/start"), ("GET", "/"), ("POST", "/mcp")]
        for has_login, (method, path) in itertools.product((True, False), asked):
            self.server.login = has_login
            for name, headers in (("key", {}), ("token", {}), ("key", self.with_key(text))):
                code, body, _ = self.ask(method, f"{path}?{name}={text}", **headers)
                self.assertEqual(code, 401, path)
                self.assertEqual(json.loads(body)["error"], serve_programs.KEY_IN_ADDRESS)
            for query in (f"text={text}", f"k=Bearer%20{text}", text, f"{text}=", f"k=%63al_{text[4:]}"):
                self.assertEqual(self.status(method, f"{path}?{query}", **self.with_key(text)), 401, query)

    def test_a_title_can_begin_as_a_key(self):
        found = json.loads(self.ask("GET", "/api/quick?text=cal_sync", **self.cookie())[1])
        self.assertEqual(found["title"], "cal_sync")

    def test_an_error_says_what_to_do(self):
        headers = self.with_key(self.make(right="write")["key"])
        for method, path, body, code, why in (
            ("GET", "/start", None, 404, "begin with /api/"),
            ("GET", "/api/tasks", None, 404, "this does not exist: GET /api/tasks"),
            ("GET", "/api/range?from=2026-12-24", None, 400, "two days are needed"),
            ("GET", "/api/year?year=x", None, 400, "this year is not possible"),
            ("POST", "/api/item", ["x"], 400, "the body must be an object"),
        ):
            status, answer, _ = self.ask(method, path, body, **headers)
            self.assertEqual(status, code, path)
            self.assertIn(why, json.loads(answer)["error"])
        body = "{'title': 'x'}"
        request = f"POST /api/item HTTP/1.1\r\nHost: x\r\nAuthorization: {headers['Authorization']}\r\n"
        for kind, why in (
            ("application/json", "the body is not JSON"),
            ("text/plain", "Content-Type: application/json"),
        ):
            answer = self.send(f"{request}Content-Type: {kind}\r\nContent-Length: {len(body)}\r\n\r\n{body}")
            self.assertIn(why, answer.decode())
        self.assertIn("send a key: Authorization: Bearer", self.ask("GET", "/api/start")[1].decode())

    def test_not_from_a_web_page(self):
        headers = self.with_key(self.make(right="write")["key"])
        for page in ("http://evil.example", "null", f"http://127.0.0.1:{self.server.server_port}"):
            for path in ("/api/item", "/mcp"):
                self.assertEqual(self.status("POST", path, {"title": "x"}, **headers, Origin=page), 403, page)
        self.assertEqual(self.status("GET", "/api/start", **headers, Sec_Fetch_Site="cross-site"), 403)
        self.assertEqual(self.cal.tasks(), [])

    def test_without_a_password_the_address_of_another_site_is_refused(self):
        """DNS rebinding: the name of another site leads to this machine."""
        headers = self.with_key(self.make(right="write")["key"])
        self.server.login = False
        for path in ("/api/start", "/mcp"):
            self.assertEqual(self.status("GET", path, **headers, Host="evil.example"), 403)

    def test_a_removed_key_is_refused_at_once(self):
        made = self.make()
        headers = self.with_key(made["key"])
        self.assertEqual(self.status("GET", "/api/start", **headers), 200)
        page = {**self.cookie(), "Sec_Fetch_Site": "same-origin"}
        self.assertEqual(self.status("POST", f"/api/keys/{made['id']}/remove", {}, **page), 200)
        self.assertEqual(self.status("GET", "/api/start", **headers), 401)
        self.assertEqual(self.status("POST", f"/api/keys/{made['id']}/remove", {}, **page), 404)
        titles = [change["title"] for change in self.cal.store.changes(2)]
        self.assertEqual(titles, ["Key removed: Watch", "New key: Watch (propose)"])

    def test_a_key_that_goes_away_while_its_request_comes(self):
        made = self.make(right="write")
        body = '{"title": "Too late"}'
        head = f"POST /api/item HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {made['key']}\r\n"
        head += f"Content-Type: application/json\r\nContent-Length: {len(body)}\r\n\r\n"
        with socket.create_connection(self.server.server_address, timeout=5) as connection:
            connection.sendall((head + body[:5]).encode())
            for _ in range(500):
                if keys.all_keys(self.cal)[0]["used"]:
                    break
                time.sleep(0.01)
            keys.remove(self.cal, made["id"])
            connection.sendall(body[5:].encode())
            self.assertIn(b"HTTP/1.1 401", connection.recv(65536))
        self.assertEqual(self.cal.tasks(), [])

    def test_undo_brings_no_key_back(self):
        made = self.make()
        keys.remove(self.cal, made["id"])
        for change in self.cal.store.changes():
            if change["title"].startswith(("Key removed", "New key")):
                self.cal.store.undo(change["id"], "you")
        self.assertEqual(self.status("GET", "/api/start", **self.with_key(made["key"])), 401)

    def test_names(self):
        self.assertEqual(self.make("  My\nwatch\u202e ")["name"], "My watch")
        for name, right, why in (("", "read", "needs a name"), ("my WATCH", "read", "has this name"), ("x", "all", "")):
            with self.assertRaisesRegex(Wrong, why):
                keys.make(self.cal, name, right)
        for number in range(keys.MOST_KEYS - 1):
            keys.make(self.cal, f"Key {number}", "read")
        with self.assertRaisesRegex(Wrong, "20 keys at most"):
            keys.make(self.cal, "One more", "read")

    def test_the_day_of_the_last_use(self):
        text = self.make()["key"]
        self.assertIsNone(keys.all_keys(self.cal)[0]["used"])
        self.status("GET", "/api/start", **self.with_key(text))
        self.assertEqual(keys.all_keys(self.cal)[0]["used"], "2026-12-23")

    def test_wrong_keys(self):
        """Many wrong keys end in 429, a good one goes on, and the log has no key."""
        good = self.with_key(self.make()["key"])
        with self.log() as log:
            code, _, head = self.ask("GET", "/api/start", **self.with_key("cal_my-secret"))
            self.assertEqual((code, head["WWW-Authenticate"]), (401, "Bearer"))
            codes = [self.status("POST", "/mcp", {}, **self.with_key(f"cal_{n}")) for n in range(25)]
        self.assertEqual(codes, [401] * (serve_programs.MOST_WRONG_KEYS - 1) + [429] * 6)
        self.assertEqual(self.status("GET", "/api/start", **good), 200)
        self.assertEqual(set(log.getvalue().splitlines()), {"a request without a good key"})

    def test_a_fault_does_not_show_the_key(self):
        text = self.make()["key"]
        with self.log() as log, mock.patch.object(api, "call", side_effect=RuntimeError("a bug")):
            code, body, _ = self.ask("GET", "/api/start", **self.with_key(text))
        self.assertEqual(code, 500)
        self.assertNotIn(text, log.getvalue() + body.decode())

    def test_a_field_with_a_wrong_type(self):
        headers = self.with_key(self.make(right="write")["key"])
        with self.log() as log:
            for path, body in (("order", {"ids": 7}), ("many", {"items": ["x"]})):
                code, answer, _ = self.ask("POST", f"/api/{path}", body, **headers)
                self.assertEqual(code, 400)
                self.assertIn("a field has a wrong type", json.loads(answer)["error"])
        self.assertIn("Traceback", log.getvalue())

    def test_many_requests_of_one_key(self):
        busy, quiet = (self.with_key(self.make(name)["key"]) for name in ("Busy", "Quiet"))
        with mock.patch.object(serve_programs, "MOST_REQUESTS", 3):
            codes = [self.status("GET", "/api/habits", **busy) for _ in range(5)]
            self.assertEqual(codes, [200, 200, 200, 429, 429])
            self.assertEqual(self.status("GET", "/api/habits", **quiet), 200)

    def test_the_size_of_a_request(self):
        """The head alone says it. The server closes the line at once, and who still sends can lose the answer."""
        headers = self.with_key(self.make(right="write")["key"])
        headers["Content-Length"] = str(serve_programs.MOST_BYTES + 1)
        for path in ("/api/item", "/mcp"):
            code, body, _ = self.ask("POST", path, {"title": "x"}, **headers)
            self.assertEqual((code, json.loads(body)["error"]), (400, "this is larger than 2,000,000 bytes"))
        self.assertEqual(self.cal.tasks(), [])

    def test_a_slow_client(self):
        """One byte from time to time keeps the connection alive, but not without an end."""
        headers = self.with_key(self.make(right="write")["key"])
        stop = threading.Event()
        head = f"POST /api/item HTTP/1.1\r\nHost: x\r\nAuthorization: {headers['Authorization']}\r\n"
        head += "Content-Type: application/json\r\nContent-Length: 5000\r\n\r\n"

        def drip(connection):
            while not stop.wait(0.05):
                try:
                    connection.sendall(b" ")
                except OSError:
                    return

        with (
            mock.patch.object(serve, "SECONDS_FOR_A_BODY", 0.5),
            socket.create_connection(self.server.server_address, timeout=5) as connection,
        ):
            connection.sendall(head.encode())
            sender = threading.Thread(target=drip, args=(connection,))
            sender.start()
            answer = connection.recv(65536)
            stop.set()
            sender.join()
        self.assertIn(b"HTTP/1.1 400", answer)

    def test_the_calendar_shows_the_name_of_the_key(self):
        headers = self.with_key(self.make("Watch", "write")["key"])
        item = json.loads(self.ask("POST", "/api/item", {"title": "From the watch"}, **headers)[1])["item"]
        self.assertEqual(self.cal.store.changes(1)[0]["who"], "key:Watch")
        self.assertEqual(self.cal.item(item["id"])["created_by"], "key:Watch")

    def propose(self, headers, title="From a program"):
        changes = [{"do": "add", "item": {"title": title}}]
        code, body, _ = self.ask("POST", "/api/proposals", {"title": "Ideas", "changes": changes}, **headers)
        return code, json.loads(body)

    def test_a_proposal_and_what_becomes_of_it(self):
        one, other = (self.with_key(self.make(name)["key"]) for name in ("One", "Other"))
        proposal = self.propose(one)[1]["proposal"]
        self.assertEqual(self.cal.tasks(), [])
        self.assertEqual(self.status("GET", f"/api/proposals/{proposal}", **other), 404)
        state = json.loads(self.ask("GET", f"/api/proposals/{proposal}", **one)[1])
        self.assertEqual((state["state"], state["lines"][0]["state"]), ("open", "open"))
        self.assertEqual(self.status("POST", f"/api/proposals/{proposal}", {"yes": "all"}, **one), 403)
        api.call(self.cal, "POST", f"/proposals/{proposal}", None, {"yes": "all"})
        state = json.loads(self.ask("GET", f"/api/proposals/{proposal}", **one)[1])
        self.assertEqual((state["state"], state["lines"][0]["state"]), ("closed", "used"))
        self.assertEqual([task["title"] for task in self.cal.tasks()], ["From a program"])

    def test_a_program_lists_its_own_proposals(self):
        one, other = (self.with_key(self.make(name)["key"]) for name in ("One", "Other"))
        keys_of_one = [self.propose(one, title)[1]["proposal"] for title in ("First", "Second", "Third")]
        key_of_other = self.propose(other)[1]["proposal"]
        api.call(self.cal, "POST", f"/proposals/{keys_of_one[1]}", None, {"no": "all"})
        first, second, third = keys_of_one
        found = [(row["id"], row["state"], row["lines"][0]["state"]) for row in self.listed(one)]
        self.assertEqual(found, [(third, "open", "open"), (first, "open", "open"), (second, "closed", "refused")])
        self.assertEqual([row["id"] for row in self.listed(other)], [key_of_other])
        self.assertEqual(self.listed(one)[0], json.loads(self.ask("GET", f"/api/proposals/{third}", **one)[1]))
        self.assertEqual(self.status("GET", "/api/proposals", **self.with_key(self.make("Eye", "read")["key"])), 403)

    def listed(self, headers):
        return json.loads(self.ask("GET", "/api/proposals", **headers)[1])["proposals"]

    def test_the_list_has_an_end_and_the_ones_that_wait_come_first(self):
        headers = self.with_key(self.make()["key"])
        waits = self.propose(headers, "It waits")[1]["proposal"]
        for number in range(propose.MOST_LISTED):
            key = self.propose(headers, f"Idea {number}")[1]["proposal"]
            propose.answer(self.cal, key, [], "all", "you")
        found = self.listed(headers)
        self.assertEqual((len(found), found[0]["id"], found[1]["id"]), (propose.MOST_LISTED, waits, key))

    def test_the_number_of_proposals_that_wait(self):
        headers = self.with_key(self.make()["key"])
        codes = [self.propose(headers, f"Idea {number}")[0] for number in range(21)]
        self.assertEqual(codes, [200] * 20 + [400])
        self.assertRegex(self.propose(headers, "One more")[1]["error"], "20 of your proposals wait already")
        self.assertEqual(self.propose(headers, "Idea 7")[0], 200)

    def test_only_the_feed(self):
        headers = self.with_key(self.make()["key"])
        self.server.feed_only = True
        self.assertEqual({self.status("GET", path, **headers) for path in ("/api/start", "/mcp")}, {404})

    def test_a_program_that_looks_for_another_login(self):
        self.assertEqual(self.status("GET", "/.well-known/oauth-protected-resource"), 404)
        self.assertEqual(self.status("DELETE", "/mcp"), 405)
        self.assertTrue(re.match("a key is missing", json.loads(self.ask("POST", "/mcp", {})[1])["error"]))

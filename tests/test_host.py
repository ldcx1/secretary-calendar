"""The contract of a host (tests/contract.py) for three of them. tests/hermes/contract.py asks a real Hermes."""

import ast
import json
import pathlib
import re
import threading
import unittest
from unittest.mock import Mock, patch

from core import host, serve
from examples.small_host import SmallBoard, SmallHost, SmallTalk
from tests import board, contract
from tests.web import Web

ROOT = pathlib.Path(__file__).resolve().parents[1]
FILES_FOR_HERMES = ("web/src/hermes/", "web/src/plugin.jsx")
COMMENT_IN_JAVASCRIPT = re.compile(r"/\*.*?\*/|(?<!:)//[^\n]*", re.S)


class NoHost(contract.Contract):
    def new_host(self):
        return host.Host()


class Example(contract.Contract):
    def new_host(self):
        return SmallHost()

    def test_it_is_small(self):
        self.assertLess(len((ROOT / "examples" / "small_host.py").read_text().splitlines()), 100)

    def test_a_stopped_question_gets_no_answer(self):
        talks = SmallTalk()
        session = talks.create("echo", "Call the plumber")

        def stopped_at_work(*_):
            talks.stop("echo", session)
            return '{"tasks": []}'

        with patch.object(threading.Thread, "start", threading.Thread.run):
            talks.send("echo", session, "What is today?", "", stopped_at_work)
        self.assertEqual([message["role"] for message in talks.read("echo", session)["messages"]], ["user"])


class StandInForHermes(contract.Contract):
    """The host of the browser tests. It must do what they expect from Hermes."""

    def new_host(self):
        kanban = board.Board(self.zone)
        kanban.make("default", "Studio")
        return board.Host(kanban, [{"title": "Call the plumber", "why": "A name starts with a large letter"}])


class OverTheWeb(Web):
    """The page asks the host through the server."""

    def host(self, name, **data):
        code, body, _ = self.ask("POST", f"/api/host/{name}", data, **self.cookie(), Sec_Fetch_Site="same-origin")
        return code, json.loads(body)

    def test_the_page_asks_the_host(self):
        self.assertEqual(self.host("can")[1]["name"], "this program")
        self.server.host = SmallHost()
        self.assertEqual(self.host("can")[1]["agents"], [{"name": "echo", "is_default": True}])
        session = self.host("talk", do="create", agent="echo", title="x")[1]["session"]
        self.assertEqual(self.host("talk", do="read", agent="echo", session=session)[1]["messages"], [])
        self.assertEqual(self.host("talk", do="read", agent="echo", session="gone")[0], 404)
        self.assertEqual(self.host("nothing")[0], 404)
        self.assertEqual(self.host("halt", id="gone"), (400, {"error": "no agent works on this"}))

    def test_only_the_page(self):
        self.server.host = SmallHost()
        key = self.key("write")
        self.assertEqual(self.status("POST", "/api/host/can", {}, **key), 404)
        self.assertEqual(self.status("POST", "/api/host/can", {}, Sec_Fetch_Site="same-origin"), 401)
        self.assertEqual(self.status("POST", "/api/host/can", {}, **self.cookie()), 403)
        self.assertEqual(self.status("POST", "/api/host/can", {}, **self.cookie(), Sec_Fetch_Site="cross-site"), 403)

    def test_a_mistake_of_the_host_is_in_the_log(self):
        """The page only misses a part. The person who writes the host must find the reason."""
        for name, parts, data in (
            ("can", {"agents": lambda: {}["cook"]}, {}),
            ("can", {"agents": lambda: ["cook", "gardener"]}, {}),
            ("cards", {"board": Mock(boards=list)}, {"from": "soon"}),
            ("talk", {"talk": Mock(create=lambda *_: None)}, {"do": "create"}),
            ("talk", {"talk": Mock(read=lambda *_: [])}, {"do": "read"}),
        ):
            self.server.host = host.Host()
            vars(self.server.host).update(parts)
            with self.log() as log:
                code, _ = self.host(name, **data)
            if data.get("from"):
                self.assertEqual((code, log.getvalue()), (400, ""))  # a wrong question of the page is no mistake
            else:
                self.assertIn("Error: ", log.getvalue(), parts)


class Mistakes(unittest.TestCase):
    """What a stranger does wrong in the class."""

    def why(self, given):
        with self.assertRaises(SystemExit) as end:
            serve.main(given)
        return str(end.exception.code)

    def test_it_does_not_start(self):
        class OnlyBoards:
            def boards(self):
                return []

        for name, value, why in (
            ("board", SmallBoard, r"board of the host must be an object: SmallBoard\(\)"),
            ("board", OnlyBoards(), "board of the host has no method works, later, cards"),
            ("talk", "echo", "talk of the host has no method create"),
            ("agents", ["echo"], "agents of the host must be a method"),
        ):
            given = SmallHost()
            setattr(given, name, value)
            self.assertRegex(self.why(given), f"^The calendar cannot start: {why}")
        self.assertRegex(self.why(SmallHost), r"SmallHost\(\) and not SmallHost$")

    def test_one_agent_is_always_the_default_one(self):
        given = host.Host()
        given.agents = lambda: [{"name": "cook"}, {"name": "gardener"}]
        self.assertEqual([agent["is_default"] for agent in host.agents_of(given)], [True, False])
        given.agents = lambda: [{"name": "cook"}, {"name": "gardener", "is_default": True}]
        self.assertEqual([agent["is_default"] for agent in host.agents_of(given)], [False, True])


def texts_in_python(code):
    """The texts of a program, without its comments and its descriptions."""
    tree = ast.parse(code)
    descriptions = [
        ast.get_docstring(node, clean=False)
        for node in ast.walk(tree)
        if hasattr(node, "body") and isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef))
    ]
    texts = [node.value for node in ast.walk(tree) if isinstance(node, ast.Constant) and isinstance(node.value, str)]
    return "\n".join(text for text in texts if text not in descriptions)


class CommonPart(unittest.TestCase):
    """What a person reads is the same with each program around the calendar: the name comes from the host."""

    def test_the_server_never_says_hermes(self):
        for file in sorted((ROOT / "core").rglob("*.py")):
            self.assertNotIn("Hermes", texts_in_python(file.read_text()), str(file.relative_to(ROOT)))

    def test_the_page_says_hermes_only_in_the_files_for_hermes(self):
        for file in sorted((ROOT / "web" / "src").rglob("*.js*")):
            name = str(file.relative_to(ROOT))
            if not name.startswith(FILES_FOR_HERMES):
                self.assertNotIn("Hermes", COMMENT_IN_JAVASCRIPT.sub("", file.read_text()), name)

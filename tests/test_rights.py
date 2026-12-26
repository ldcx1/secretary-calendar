"""Which right each address and each tool needs: core/rights.py, compared with the code, API.md and the server."""

import ast
import itertools
import json
import pathlib
import re

from core import mcp, rights, tools
from tests.web import Web

ROOT = pathlib.Path(__file__).resolve().parents[1]
CODE = {"core/api.py": "_answer", "core/numbers/__init__.py": "call"}
TOOLS = {
    "calendar_show": {"from": "2026-12-23"},
    "calendar_tasks": {},
    "calendar_task": {"id": "ITEM"},
    "calendar_plan": {"from": "2026-12-23"},
    "calendar_change": {"changes": [{"do": "add", "item": {"title": "From a program"}}]},
    "calendar_undo": {},
    "calendar_proposals": {},
}


def without_names(address):
    return re.sub(r"\{\w+\}", "{}", address)


def addresses_in_code():
    """Each `case` with a method and a path. A name in the pattern stands for any text."""
    for file, function in CODE.items():
        tree = ast.parse((ROOT / file).read_text())
        [table] = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == function]
        start = "/numbers" if "numbers" in file else ""
        [match] = [node for node in ast.walk(table) if isinstance(node, ast.Match)]
        for case in match.cases:
            method, *parts = case.pattern.patterns
            if isinstance(method, ast.MatchAs):  # the numbers have a table of their own
                continue
            words = [part.value.value if isinstance(part, ast.MatchValue) else "{}" for part in parts]
            yield f"{method.value.value} {start}/{'/'.join(words)}"


class Tables(Web):
    def test_each_address_of_the_code_is_in_the_table(self):
        in_code = list(addresses_in_code())
        self.assertGreater(len(in_code), 50)
        self.assertEqual(sorted(in_code), sorted(map(without_names, rights.OF_ADDRESS)))

    def test_two_lines_of_the_table_never_fit_the_same_address(self):
        """Else the code could take one of them, and the check of the right the other one."""

        def can_be_one(one, other):
            a, b = one.replace(" ", "/").split("/"), other.replace(" ", "/").split("/")
            return len(a) == len(b) and all(x == y or "{" in x + y for x, y in zip(a, b, strict=True))

        found = {(a, b) for a, b in itertools.combinations(rights.OF_ADDRESS, 2) if can_be_one(a, b)}
        self.assertEqual(found, set())

    def test_the_document_has_the_same_table(self):
        rows = re.findall(r"^\| `([A-Z]+ /[^`]*)` \| (\w+) \|", (ROOT / "API.md").read_text(), re.M)
        self.assertEqual(dict(rows), rights.OF_ADDRESS)
        self.assertEqual(len(rows), len(rights.OF_ADDRESS))

    def test_each_tool_has_a_right(self):
        self.assertEqual([schema["name"] for schema in tools.OVER_MCP], list(rights.OF_TOOL))
        self.assertEqual(list(mcp.TITLES), list(rights.OF_TOOL))
        self.assertEqual(set(rights.OF_TOOL), set(TOOLS))


class EachRight(Web):
    """Each right against each address and each tool, through the server."""

    def setUp(self):
        super().setUp()
        self.item = self.add("Call the plumber", "2026-12-24T10:00")
        self.keys = {right: self.key(right) for right in rights.RIGHTS}

    def all_data(self):
        """All that a program could have changed. Two things are no change: the day when a key was used, and which cards
        the page "Numbers" shows today."""
        with self.cal.store.open() as db:
            tables = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
            data = {name: list(map(tuple, db.execute(f'SELECT * FROM "{name}"'))) for name in tables}
        data["setting"] = [row for row in data["setting"] if row[0] != "numbers" and not row[0].startswith("key:")]
        return data

    def try_address(self, address, right):
        method, _, path = address.partition(" ")
        path = path.replace("{id}", self.item).replace("{table}", "list")
        body = None if method == "GET" else {"title": "From a program"}
        query = "?from=2026-12-21&to=2026-12-28&text=x" if method == "GET" else ""
        return self.ask(method, f"/api{path}{query}", body, **self.keys[right])[:2]

    def test_addresses(self):
        for right in rights.RIGHTS:
            for address, needed in rights.OF_ADDRESS.items():
                before = self.all_data()
                code, body = self.try_address(address, right)
                may = needed != rights.PERSON and rights.RIGHTS.index(needed) <= rights.RIGHTS.index(right)
                with self.subTest(right=right, address=address):
                    self.assertEqual(code != 403, may, body)
                    if not may or needed == "read" or address.startswith("GET"):
                        self.assertEqual(self.all_data(), before)

    def test_tools(self):
        for right in rights.RIGHTS:
            listed = [tool["name"] for tool in self.mcp(right, "tools/list")["tools"]]
            for name, needed in rights.OF_TOOL.items():
                before = self.all_data()
                arguments = json.loads(json.dumps(TOOLS[name]).replace("ITEM", self.item))
                answer = json.loads(self.mcp(right, "tools/call", name=name, arguments=arguments)["content"][0]["text"])
                may = rights.RIGHTS.index(needed) <= rights.RIGHTS.index(right)
                with self.subTest(right=right, tool=name):
                    self.assertEqual("needs the right" not in answer.get("error", ""), may, answer)
                    self.assertEqual(name in listed, may)
                    if not may or name in mcp.ONLY_READ:
                        self.assertEqual(self.all_data(), before)

    def test_only_write_changes_the_calendar(self):
        """In a list where agents may write, a key with "propose" still proposes."""
        inbox = {"id": "inbox", "name": "Inbox", "agent": "write"}
        self.cal.put_simple("list", inbox, "you")
        for right, titles in (("propose", []), ("write", ["From a program"])):
            answer = self.mcp(right, "tools/call", name="calendar_change", arguments=TOOLS["calendar_change"])
            self.assertFalse(answer["isError"])
            found = [task["title"] for task in self.cal.tasks() if task["title"] == "From a program"]
            self.assertEqual(found, titles, right)

    def test_an_unknown_address(self):
        for path in ("/api/none", "/api/item", "/api/keys/none", "/api/login", "/api/logout", "/api/host/can", "/api/"):
            self.assertEqual(self.status("PUT", path, {}, **self.keys["write"]), 404, path)

    def test_an_address_written_in_another_way(self):
        for path in ("//api/settings", "/api//settings", "/api/settings/", "/api/%73ettings", "/api/item/../settings"):
            self.assertIn(self.status("PUT", path, {"clock": 12}, **self.keys["write"]), (403, 404), path)
        self.assertEqual(self.cal.settings()["clock"], 24)

    def test_what_a_key_does_not_see(self):
        secret = "https://calendar.example/private-address.ics"
        with self.cal.store.change("you", "Settings") as change:
            layers = [{"name": "Work", "url": secret, "color": "gray", "private": True}]
            change.put("setting", {"key": "layers", "value": layers})
        for right in rights.RIGHTS:
            start = self.ask("GET", "/api/start", **self.keys[right])[1].decode()
            self.assertNotIn("private-address", start)
            self.assertNotIn(str(self.folder), start)
        self.assertIn("private-address", self.ask("GET", "/api/start", **self.cookie())[1].decode())

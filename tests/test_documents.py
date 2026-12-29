"""The documents for a person who connects something: each example in them runs as it stands there."""

import ast
import http.server
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import threading
import unittest
from datetime import datetime

from core import VERSION, api, propose, quick_places, serve
from core.calendar import Calendar
from tests import contract
from tests.base import Case
from tests.web import Web

ROOT = pathlib.Path(__file__).resolve().parents[1]
FILE_IN_TEXT = re.compile(r"Save this\s+as\s+`([\w.]+)`[^\n]*:\n\n```\w+\n(.*?)```", re.S)
COMMAND = re.compile(r"```bash\n(.*?)```", re.S)


def document(name):
    return (ROOT / name).read_text()


def files_in(name):
    return dict(FILE_IN_TEXT.findall(document(name)))


def run(command, **environment):
    return subprocess.run(
        command, env={**os.environ, **environment}, cwd=ROOT, capture_output=True, text=True, timeout=60
    )


class Model(http.server.BaseHTTPRequestHandler):
    """A stand-in for the chat address of a language model."""

    def do_POST(self):
        question = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.asked.append(question)
        answer = json.dumps({"title": "Call the plumber", "why": "A name starts with a large letter"})
        body = json.dumps({"choices": [{"message": {"content": answer}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


class MyHost(contract.Contract):
    """docs/host.md: its own example passes the contract."""

    def new_host(self):
        server = http.server.HTTPServer(("127.0.0.1", 0), Model)
        server.asked = self.asked = []
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        settings = {"MODEL": "my-model", "MODEL_ADDRESS": f"http://127.0.0.1:{server.server_port}"}
        os.environ.update(settings)
        self.addCleanup(lambda: [os.environ.pop(name) for name in settings])
        [(name, text)] = files_in("docs/host.md").items()
        file = self.folder / name
        file.write_text(text)
        spec = importlib.util.spec_from_file_location("my_host", file)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.MyHost()

    def test_the_model_gets_the_texts_apart_from_its_orders(self):
        self.test_the_model_proposes_and_changes_nothing()
        system, user = self.asked[0]["messages"]
        self.assertNotIn("call the plumber", system["content"])
        self.assertIn("call the plumber", user["content"])


class Programs(Web):
    def setUp(self):
        super().setUp()
        self.add("Write the report", "2026-12-23T15:00", 30)
        self.address = f"http://127.0.0.1:{self.server.server_port}"

    def key_text(self, right):
        return self.key(right)["Authorization"].removeprefix("Bearer ")

    def test_the_program_with_a_key(self):
        [(name, text)] = files_in("docs/keys.md").items()
        file = self.folder / name
        file.write_text(text)
        done = run([sys.executable, str(file)], CALENDAR=self.address, CALENDAR_KEY=self.key_text("propose"))
        self.assertEqual((done.returncode, done.stderr), (0, ""))
        self.assertRegex(done.stdout, r"^15:00 Write the report\nProposed: \w{12}\nIt is open\n$")
        self.assertEqual([one["by"] for one in propose.open_ones(self.cal)], ["key:propose"])
        done = run([sys.executable, str(file)], CALENDAR=self.address, CALENDAR_KEY=self.key_text("read"))
        [says] = re.findall(r"```text\n(.*?)```", document("docs/keys.md"), re.S)
        self.assertEqual((done.returncode, done.stderr), (1, says))

    def test_a_block_has_the_fields_of_the_document(self):
        self.habit("Read", time="07:30", minutes=30)
        found = json.loads(self.ask("GET", "/api/range?from=2026-12-23&to=2026-12-24", **self.key("read"))[1])
        blocks = {block["kind"]: block for block in found["blocks"]}
        part = document("API.md").split("**A block**")[1].split("\n\n")[1]
        rows = [row.split("|")[1:3] for row in part.splitlines()[2:]]
        self.assertTrue(rows)
        for names, about in rows:
            for name in re.findall(r"`(\w+)`", names):
                self.assertIn(name, blocks["task"])
                if "Not in a habit" not in about and name != "place_id":
                    self.assertIn(name, blocks["habit"])

    def test_the_file_of_an_ai_program(self):
        [(_, text)] = files_in("docs/mcp.md").items()
        text = text.replace("/path/to/data", str(self.folder)).replace("/path/to/calendar", str(ROOT))
        calendar = json.loads(text)["mcpServers"]["calendar"]
        [line] = re.findall(r"^echo '(.*?)' \|", document("docs/mcp.md"), re.S | re.M)
        environment = {**os.environ, **calendar["env"]}
        command = [calendar["command"], *calendar["args"]]
        done = subprocess.run(
            command, input=line.replace("\n", "") + "\n", env=environment, cwd="/", capture_output=True, text=True
        )
        self.assertEqual((done.returncode, done.stderr), (0, ""))
        self.assertIn("Write the report", json.loads(done.stdout)["result"]["content"][0]["text"])

    def test_the_message_over_http(self):
        [text] = [text for text in COMMAND.findall(document("docs/mcp.md")) if text.startswith("curl")]
        [headers] = [dict(re.findall(r'-H "([\w-]+): (.*?)"', text))]
        headers["Authorization"] = self.key("read")["Authorization"]
        [body] = re.findall(r"-d '(.*?)'", text, re.S)
        code, answer, _ = self.ask("POST", "/mcp", json.loads(body), **headers)
        self.assertEqual((code, len(json.loads(answer)["result"]["tools"])), (200, 3))


class Copy(Case):
    def test_the_command_for_a_copy(self):
        """It runs as it stands in the file: with the spaces of the list before it."""
        [command] = COMMAND.findall(document("docs/data.md"))
        self.add("Write the report")
        beside = self.folder / ".hermes/plugin-data"
        beside.mkdir(parents=True)
        (beside / "secretary-calendar").symlink_to(self.folder)
        done = run(["bash", "-ec", command], HOME=str(self.folder))
        self.assertEqual((done.returncode, done.stderr), (0, ""))
        self.assertEqual((self.folder / "copy.db").stat().st_mode & 0o777, 0o600, "it has all that data.db has")
        copy = Calendar(self.folder / "copy.db", zone=self.zone)
        self.assertEqual([item["title"] for item in copy.store.all("item")], ["Write the report"])


def texts_of_the_code():
    """Each text in core/. A value inside it becomes "..."."""
    for file in (ROOT / "core").rglob("*.py"):
        for node in ast.walk(ast.parse(file.read_text())):
            if isinstance(node, ast.JoinedStr):
                yield "".join(part.value if isinstance(part, ast.Constant) else "..." for part in node.values)
            elif isinstance(node, ast.Constant) and isinstance(node.value, str):
                yield node.value


class Words(unittest.TestCase):
    def test_what_goes_wrong_is_what_the_program_says(self):
        """The sentences in the parts "When something is wrong" stand in the code too."""
        texts = set(texts_of_the_code())
        long_enough = [text for text in texts if len(text.replace("...", "")) > 15]  # "...: ..." fits everything
        patterns = [re.compile("[^:]*".join(map(re.escape, text.split("...")))) for text in long_enough]
        for name in ("API.md", "docs/keys.md", "docs/mcp.md", "docs/host.md"):
            part = document(name).split("## When something is wrong")[1].split("\n## ")[0]
            sentences = [text for text in re.findall(r"`([^`]+)`", part) if text.count(" ") > 2]
            self.assertTrue(sentences)
            for sentence in sentences:
                is_said = any(pattern.fullmatch(sentence) for pattern in patterns)
                is_begin = any(text.startswith(sentence) for text in texts)
                self.assertTrue(is_said or is_begin, f"{name}: nothing in core/ says: {sentence}")

    def test_the_proxy_lets_as_much_through_as_the_server_takes(self):
        [megabytes] = re.findall(r"client_max_body_size (\d+)m;", document("docs/without-hermes.md"))
        self.assertGreaterEqual(int(megabytes) * 1024**2, serve.MOST_BYTES)

    def test_each_version_has_a_part_in_the_changes(self):
        self.assertIn(f"\n## {VERSION}\n", document("CHANGES.md"))
        self.assertIn(f"# The API, version {api.API_VERSION}\n", document("API.md"))

    def test_the_links(self):
        for file in [*ROOT.glob("*.md"), *(ROOT / "docs").glob("*.md")]:
            text = file.read_text()
            for target in re.findall(r"\]\((?!https?:)([^)#]*)(?:#[^)]*)?\)", text):
                if target:
                    self.assertTrue((file.parent / target).exists(), f"{file.name}: {target}")
            for target, anchor in re.findall(r"\]\((?!https?:)([^)#]*)#([^)]*)\)", text):
                other = (file.parent / target).read_text() if target else text
                titles = re.findall(r"^#+ (.*)$", other, re.M)
                anchors = [re.sub(r"[^\w -]", "", title).strip().lower().replace(" ", "-") for title in titles]
                self.assertIn(anchor, anchors, f"{file.name}: {target}#{anchor}")

    def test_the_words_for_a_place(self):
        [line] = re.findall(
            r"^\*\*Or write it\*\* into the line: (.*?)\. Below it", document("docs/calendar.md"), re.S | re.M
        )
        places = [{"id": "home", "name": "Home"}, {"id": "office", "name": "Office"}]
        examples = re.findall(r"`(.*?)`", line)
        self.assertEqual(len(examples), 5)
        for example in examples:
            with self.subTest(example=example):
                found = quick_places.read(example, datetime(2026, 12, 24, 10, 20), places)
                self.assertTrue(found["place"])
                self.assertIsNone(found["problem"])

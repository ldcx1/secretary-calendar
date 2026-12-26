"""The part that Hermes loads, with a stand-in for Hermes. The real one is tested in tests/hermes."""

import importlib.util
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock

from core import VERSION, ask_model

ROOT = pathlib.Path(__file__).resolve().parents[1]
PLUGIN = "secretary_calendar_plugin"

LOAD_IT_HERE = """
import importlib.util, sys
spec = importlib.util.spec_from_file_location("plugin", "__init__.py", submodule_search_locations=["."])
sys.modules["plugin"] = module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
"""


def load_plugin(test):
    """The plugin as Hermes loads it: a package with a name of its own. After the test it is gone."""
    spec = importlib.util.spec_from_file_location(PLUGIN, ROOT / "__init__.py", submodule_search_locations=[str(ROOT)])
    module = importlib.util.module_from_spec(spec)
    sys.modules[PLUGIN] = module
    test.addCleanup(forget_plugin)
    spec.loader.exec_module(module)
    return module


def forget_plugin():
    for name in list(sys.modules):
        if name.split(".")[0] == PLUGIN:
            del sys.modules[name]


class Hermes:
    """The context that a plugin gets in `register`. It remembers what the plugin gives."""

    llm = None
    dispatch_tool = None

    def __init__(self):
        self.tools = []
        self.hooks = {}

    def register_tool(self, name, **more):
        self.tools.append(name)

    def register_hook(self, name, function):
        self.hooks[name] = function

    def register_rpc(self, name, function):
        pass


class Plugin(unittest.TestCase):
    def test_one_version(self):
        self.assertIn(f'version: "{VERSION}"', (ROOT / "plugin.yaml").read_text())
        self.assertIn(f'"version": "{VERSION}"', (ROOT / "web" / "package.json").read_text())

    def names_in_the_manifest(self, kind):
        text = (ROOT / "plugin.yaml").read_text()
        part = text.split(f"provides_{kind}s:")[1].split("provides_")[0]
        return sorted(line.strip("- ") for line in part.splitlines() if line.strip())

    def test_the_manifest_names_all_tools_and_hooks(self):
        hermes = Hermes()
        load_plugin(self).register(hermes)
        self.assertEqual(self.names_in_the_manifest("tool"), sorted(hermes.tools))
        self.assertEqual(self.names_in_the_manifest("hook"), sorted(hermes.hooks))

    def test_the_package_has_all_that_the_plugin_loads(self):
        with tempfile.TemporaryDirectory() as folder:
            subprocess.run(["bash", str(ROOT / "package.sh"), folder], check=True)
            command = [sys.executable, "-I", "-B", "-c", LOAD_IT_HERE]
            done = subprocess.run(command, cwd=folder, capture_output=True, text=True)
            self.assertEqual((done.returncode, done.stderr), (0, ""))

    def test_the_folder_of_the_data_is_private(self):
        """You write the tokens for the reminders into it yourself, perhaps without thinking of their rights."""
        home = pathlib.Path(self.enterContext(tempfile.TemporaryDirectory()))
        hermes = types.SimpleNamespace(get_default_hermes_root=lambda: str(home))
        with mock.patch.dict(sys.modules, hermes_constants=hermes):
            folder = load_plugin(self).data_folder()
        self.assertEqual((folder.relative_to(home).parts[0], folder.stat().st_mode & 0o777), ("plugin-data", 0o700))

    def test_the_facts_of_the_reminders_stay_in_their_room(self):
        module, hermes, rooms = load_plugin(self), Hermes(), []
        module.register(hermes)
        facts = hermes.hooks["pre_llm_call"]
        gateway = {
            "gateway": types.ModuleType("gateway"),
            "gateway.session_context": types.SimpleNamespace(get_session_env=lambda name, other: "!room"),
        }
        with (
            mock.patch.dict(sys.modules, gateway),
            mock.patch.object(module, "open_calendar", lambda: "cal"),
            mock.patch.object(module.talk, "facts", lambda cal, session: f"talk {session}"),
            mock.patch.object(module.remind, "facts", lambda cal, room: rooms.append(room)),
        ):
            self.assertIsNone(facts(session_id="s1", platform="matrix", user_message="x"))
            self.assertEqual(rooms, ["!room"])
            self.assertEqual(facts(session_id="s1", platform="webapp"), "talk s1")
            self.assertEqual(rooms, ["!room"], "a chat in the page does not look for a room")

    def test_an_old_hermes_gets_a_clear_text(self):
        with self.assertRaisesRegex(RuntimeError, "needs Hermes 1.0.8 or newer"):
            load_plugin(self).register(types.SimpleNamespace(register_tool=None))


class HostOfHermes(unittest.TestCase):
    """The class Host of the plugin, with a model and a board that give fixed answers."""

    def test_an_answer_that_is_too_long_is_cut(self):
        # Hermes checks the answer against the schema and stops at a limit. So it gets the limits as words.
        questions = []

        def complete_structured(**question):
            questions.append(question)
            return types.SimpleNamespace(parsed={"title": "x" * 300, "minutes": 9999}, text="")

        schema = {
            "type": "object",
            "required": ["title"],
            "properties": {
                "title": {"type": "string", "maxLength": 120},
                "minutes": {"type": "integer", "minimum": 5, "maximum": 480},
                "steps": {"type": "array", "maxItems": 8, "items": {"type": "string", "maxLength": 120}},
            },
        }
        hermes = types.SimpleNamespace(llm=types.SimpleNamespace(complete_structured=complete_structured))
        answer = load_plugin(self).Host(hermes).model("", "", schema)
        given = questions[0]["json_schema"]
        for limit in ("maxLength", "maxItems", "minimum", "maximum"):
            self.assertNotIn(f'"{limit}"', json.dumps(given))
        self.assertEqual(given["properties"]["minutes"], {"type": "integer", "description": "5 or more, 480 or less"})
        self.assertEqual(ask_model.shape(answer, schema), {"title": "x" * 120, "minutes": 480})

    def test_no_board(self):
        module = load_plugin(self)

        def has_board(dispatch_tool):
            return module.Host(types.SimpleNamespace(dispatch_tool=dispatch_tool)).board.works()

        def stops(*args, **more):
            raise RuntimeError("no such tool")

        self.assertFalse(has_board(lambda *args, **more: '{"error": "Unknown tool: kanban_list"}'))
        self.assertFalse(has_board(lambda *args, **more: '{"error": "The plugin kanban is off"}'))
        self.assertFalse(has_board(stops))
        self.assertTrue(has_board(lambda *args, **more: '{"tasks": []}'))


class Name(unittest.TestCase):
    """The plugin has one name. Hermes, the page, the data and the documents all use it."""

    PLACES = (
        r"plugin-data/([\w-]+)",
        r"/api/plugins/([\w-]+)",
        r"/plugins/([\w-]+)/",
        r"plugins (?:enable|update|remove) ([\w-]+)",
        r"hermes\.plugin\.([\w-]+)\.",
        r"[`'\"]plugin\.([\w-]+)\.",
        r"UID:\{[^\n]*\}@([\w-]+)",
        r"\.\*@([\w-]+)",
    )
    KINDS = (".py", ".md", ".js", ".jsx", ".cjs", ".sh", ".yaml")
    NOT_OURS = {"node_modules", ".git", "dist"}

    def files(self):
        for file in ROOT.rglob("*"):
            path = file.relative_to(ROOT)
            if file.suffix in self.KINDS and not self.NOT_OURS & set(path.parts):
                yield path.as_posix(), file.read_text()

    def test_one_name(self):
        name = re.match(r"name: ([a-z0-9-]+)\n", (ROOT / "plugin.yaml").read_text())[1]
        self.assertEqual(json.loads((ROOT / "dashboard" / "manifest.json").read_text())["name"], name)
        self.assertIn(f'NAME = "{name}"', (ROOT / "__init__.py").read_text())
        self.assertIn(f"id: '{name}'", (ROOT / "web/src/plugin.jsx").read_text())
        places_with_a_name = set()
        for path, text in self.files():
            for place in self.PLACES:
                for other in re.findall(place, text):
                    places_with_a_name.add(place)
                    self.assertEqual(other, name, f"{path}: {place}")
        self.assertEqual(places_with_a_name, set(self.PLACES))  # each pattern finds its place, so it can fail

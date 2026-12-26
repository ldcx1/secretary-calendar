"""The contract of a host (tests/contract.py) with Hermes itself: the real board and its tools, and a stand-in for the
answer of the model. It runs as cards.py does: `run.sh check` starts both."""

import importlib
import importlib.util
import os
import pathlib
import pkgutil
import sys
import tempfile
import types
import unittest

HOME = tempfile.mkdtemp()
os.environ.update(HERMES_HOME=HOME, HOME=HOME, TZ="UTC")
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), "/opt/hermes"]
SETTINGS = pathlib.Path(HOME) / "config.yaml"
SETTINGS.write_text("toolsets: [kanban]\n")
for name in ("writer", "helper"):
    (pathlib.Path(HOME) / "profiles" / name).mkdir(parents=True)
    (pathlib.Path(HOME) / "profiles" / name / "config.yaml").write_text("toolsets: []\n")

import tools.kanban_tools  # noqa: E402,F401  the tools of the board
from hermes_cli import kanban_db  # noqa: E402
from tools.registry import registry  # noqa: E402

PLUGIN = "calendar_plugin"


def load_plugin():
    """As Hermes loads it: core/ is a part of the plugin. The tests know it as "core", and an error of one is not an
    error of the other. So both names lead to the same modules."""
    folders = [str(ROOT)]
    spec = importlib.util.spec_from_file_location(PLUGIN, ROOT / "__init__.py", submodule_search_locations=folders)
    plugin = importlib.util.module_from_spec(spec)
    sys.modules[PLUGIN] = plugin
    spec.loader.exec_module(plugin)
    core = importlib.import_module(f"{PLUGIN}.core")
    for module in pkgutil.walk_packages(core.__path__, f"{PLUGIN}.core."):
        if not module.name.endswith("__main__"):
            importlib.import_module(module.name)
    for name in [name for name in sys.modules if name.startswith(f"{PLUGIN}.core")]:
        sys.modules[name.removeprefix(f"{PLUGIN}.")] = sys.modules[name]
    return plugin


plugin = load_plugin()

from tests.contract import Contract  # noqa: E402  only here, because it takes the modules of the plugin


class Model:
    def complete_structured(self, **question):
        return types.SimpleNamespace(parsed={"title": "Call the plumber", "why": "A large letter"}, text="")


class InHermes(Contract):
    @classmethod
    def setUpClass(cls):
        kanban_db.create_board("shop", name="The shop")

    def new_host(self):
        return plugin.Host(types.SimpleNamespace(dispatch_tool=registry.dispatch, llm=Model()))

    def test_it_is_a_whole_hermes(self):
        """Without this, a part that is missing would only be skipped."""
        can = self.ask("can")
        self.assertEqual(
            (can["name"], can["model"], can["board"], can["later"]),
            ("Hermes", True, True, True),
        )

    def agents_that_are_off(self, settings):
        SETTINGS.write_text(f"toolsets: [kanban]\n{settings}")
        self.addCleanup(SETTINGS.write_text, "toolsets: [kanban]\n")
        agents = self.ask("can")["agents"]
        self.assertEqual({agent["name"] for agent in agents}, {"default", "writer", "helper"})
        return {agent["name"] for agent in agents if agent["off"]}

    def test_an_agent_that_gets_no_cards_is_off(self):
        self.assertEqual(self.agents_that_are_off(""), set())
        self.assertEqual(self.agents_that_are_off("kanban: {dispatch_profiles: [Writer]}\n"), {"helper"})
        self.assertEqual(self.agents_that_are_off("kanban: {dispatch_profiles: 'helper, default'}\n"), {"writer"})
        self.assertEqual(self.agents_that_are_off("kanban: {dispatch_profiles: []}\n"), {"writer", "helper"})


if __name__ == "__main__":
    unittest.main(verbosity=2, defaultTest="InHermes")

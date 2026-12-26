"""How many MB the plugin adds to a program. Hermes loads it two times: for the tools of the agents and for the page.

CALENDAR_DATA=<folder> python3 -m tests.memory_in_hermes"""

import importlib
import importlib.util
import json
import pathlib
import sys
import types

ROOT = pathlib.Path(__file__).resolve().parents[1]
HERMES_HAS_ALREADY = ("asyncio", "email.message", "http.client", "sqlite3", "ssl", "urllib.request")
ROUNDS = 5
SIX_WEEKS = {"from": "2026-11-30", "to": "2027-01-11"}
REQUESTS = (
    ("GET", "/start"),
    ("GET", "/proposals"),
    ("GET", "/range", SIX_WEEKS),
    ("GET", "/year", {"year": "2026"}),
    ("POST", "/tasks", {}, {"query": {"state": "done"}}),
    ("GET", "/numbers/page"),
)


def memory():
    status = pathlib.Path("/proc/self/status").read_text()
    return int(status.partition("VmRSS:")[2].split()[0]) / 1024


def load_plugin(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "__init__.py", submodule_search_locations=[str(ROOT)])
    sys.modules[name] = plugin = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(plugin)
    return plugin


def main():
    sys.modules["hermes_constants"] = types.SimpleNamespace(get_default_hermes_root=lambda: "")
    for name in HERMES_HAS_ALREADY:
        importlib.import_module(name)
    before = memory()
    load_plugin("plugin_of_the_tools")
    page = load_plugin("plugin_of_the_page")
    api = importlib.import_module("plugin_of_the_page.core.api")
    for _ in range(ROUNDS):
        for request in REQUESTS:
            json.dumps(api.call(page.open_calendar(), *request))
    print(memory() - before)


if __name__ == "__main__":
    main()

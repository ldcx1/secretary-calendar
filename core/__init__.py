"""The calendar itself: data, repeats, places, habits, the planner, import and export.

Nothing here knows Hermes. The interface is `api.call(calendar, method, path, query, body)`: the plugin
(../dashboard/plugin_api.py) and the small web server (serve.py) both use it. host.py is what the program around the
calendar gives, and mcp.py is the way in for an AI."""

VERSION = "0.1.1"

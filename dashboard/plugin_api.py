"""The addresses of the page: /api/plugins/secretary-calendar/... Hermes checks the login before a request comes here.

All of them go to core/api.py. The reminders and the copy in Google run here too: core/background.py."""

import asyncio
import contextvars
import importlib.util
import json
import os
import pathlib
import sys

from fastapi import APIRouter, HTTPException, Request, Response

ROOT = pathlib.Path(__file__).resolve().parent.parent
PACKAGE = "secretary_calendar_page"
MOST_BYTES = 25_000_000


def load_plugin():
    """Hermes loads this file alone, without its package. So it loads the plugin under a name of its own, and after an
    update of the plugin it loads all of it again."""
    for name in [name for name in sys.modules if name == PACKAGE or name.startswith(f"{PACKAGE}.")]:
        del sys.modules[name]
    spec = importlib.util.spec_from_file_location(PACKAGE, ROOT / "__init__.py", submodule_search_locations=[str(ROOT)])
    package = importlib.util.module_from_spec(spec)
    sys.modules[PACKAGE] = package
    spec.loader.exec_module(package)
    return package


plugin = load_plugin()
api = importlib.import_module(f"{PACKAGE}.core.api")
google = importlib.import_module(f"{PACKAGE}.core.google")
packing = importlib.import_module(f"{PACKAGE}.core.packing")
work = importlib.import_module(f"{PACKAGE}.core.work")
workers = importlib.import_module(f"{PACKAGE}.core.workers").workers
router = APIRouter()


@router.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH"])
async def every_address(path: str, request: Request):
    raw = await read_body(request)
    # Hermes refuses a write from another page already. JSON is a second lock: a form of another site cannot send it.
    if raw and not request.headers.get("content-type", "").startswith("application/json"):
        raise HTTPException(415, "only JSON")
    # The own process that Hermes has for plugins unpacks an answer, and it says to the page that it is still packed.
    accepted = None if request.url.hostname == "plugin-host" else request.headers.get("accept-encoding")
    query = {name: value for name, value in request.query_params.items() if name != "profile"}

    def answer():
        body = json.loads(raw) if raw else {}
        found = api.call(plugin.open_calendar(), request.method, f"/{path}", query, body, plugin.YOU)
        # A dict would go through the checks of FastAPI. They take longer than to read the days.
        text = json.dumps(found, ensure_ascii=False).encode()
        packed, headers = packing.pack(text, accepted)
        return Response(packed, media_type="application/json", headers=headers)

    try:
        with_the_rights_of_this_request = contextvars.copy_context().run
        return await asyncio.get_running_loop().run_in_executor(workers, with_the_rights_of_this_request, answer)
    except plugin.Wrong as error:
        raise HTTPException(400, str(error)) from None
    except LookupError:
        raise HTTPException(404, "this does not exist") from None
    except (ValueError, RecursionError):  # json gives the second one for thousands of brackets
        raise HTTPException(400, "this is not valid") from None


async def read_body(request):
    body = b""
    async for part in request.stream():
        body += part
        if len(body) > MOST_BYTES:
            raise HTTPException(413, "this is larger than 25 MB")
    return body


work.start(plugin.open_calendar)
if os.environ.get("CALENDAR_REMINDERS", "on") != "off":  # "off": another program sends them (core/serve.py --feed-only)
    plugin.remind.start(plugin.open_calendar, plugin.board)
google.start(plugin.open_calendar)  # it does nothing until you switch it on and sign in

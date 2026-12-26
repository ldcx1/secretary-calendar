"""The tools of the calendar for each program that speaks MCP, the Model Context Protocol (modelcontextprotocol.io).

As a program it speaks on its standard input and output, one JSON message on each line. An AI program starts it:

  python3 -m core.mcp --data FOLDER [--name NAME] [--right read|propose|write]

serve.py answers the same messages at /mcp, for a key (keys.py). It is built for the version 2026-07-28 of the standard,
where each request stands alone. Clients of the two versions before it begin with "initialize"."""

import argparse
import base64
import json
import os
import pathlib
import sys
import traceback

from . import VERSION, rights, tools
from .calendar import Calendar
from .clock import Wrong
from .fields import line
from .tool_answers import ABOUT

NEWEST = "2026-07-28"
OLDER = ("2025-11-25", "2025-06-18")
MOST_BYTES = 2_000_000
SECONDS_TO_KEEP = 3600  # the tools of a key change only with a new version of the calendar
META = "io.modelcontextprotocol/"
INSTRUCTIONS = (
    "This is the calendar of a person, with events, tasks and habits. The tools read it, and they propose changes. "
    "Begin with calendar_show: without arguments it shows today, and says what day it is. A proposal waits until the "
    "person says yes on the page of the calendar, so tell the person that it waits there. "
    f"{ABOUT}"
)
TITLES = {
    "calendar_show": "Show days",
    "calendar_tasks": "Find tasks",
    "calendar_task": "Read one task",
    "calendar_plan": "Propose times",
    "calendar_change": "Propose changes",
    "calendar_undo": "Take back a change",
    "calendar_proposals": "See what became of proposals",
}
ONLY_READ = [name for name, right in rights.OF_TOOL.items() if right == "read"] + ["calendar_proposals"]

NOT_JSON = -32700
NOT_A_REQUEST = -32600
NO_METHOD = -32601
WRONG_PARAMS = -32602
OTHER_HEADERS = -32020
OTHER_VERSION = -32022


class Fault(Exception):
    """An error of the protocol. A tool that says no is a normal answer, so that the model can read it."""

    def __init__(self, code, words, data=None):
        super().__init__(words)
        self.code = code
        self.data = data


def answer(cal, message, who, right, is_older=False, headers=None, log_fault=traceback.print_exc):
    """The answer to one message, or None when it needs none. `is_older`: this client began with "initialize".
    `headers`: only over HTTP. `log_fault`: writes the fault of this moment into the log."""
    key = message.get("id") if isinstance(message, dict) else None
    try:
        method, params = _read(message)
        if key is None:
            return None
        if method != "initialize" and not is_older:
            _check_version(params)
            _check_headers(headers, method, params)
        return {"jsonrpc": "2.0", "id": key, "result": _result(cal, method, params, who, right, is_older, log_fault)}
    except Fault as fault:
        return error(fault, key)


def error(fault, key=None):
    about = {"code": fault.code, "message": str(fault)}
    if fault.data:
        about["data"] = fault.data
    return {"jsonrpc": "2.0", "id": key, "error": about}


def _read(message):
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or not isinstance(message.get("method"), str):
        raise Fault(NOT_A_REQUEST, "this is not one JSON-RPC request")
    if "id" in message and (isinstance(message["id"], bool) or not isinstance(message["id"], (str, int))):
        raise Fault(NOT_A_REQUEST, "the id must be a text or a whole number")
    params = message.get("params", {})
    if not isinstance(params, dict):
        raise Fault(WRONG_PARAMS, "params must be an object")
    return message["method"], params


def _result(cal, method, params, who, right, is_older, log_fault):
    match method:
        case "server/discover":
            return _done(
                supportedVersions=[NEWEST, *OLDER],
                capabilities={"tools": {}},
                instructions=INSTRUCTIONS,
                _meta={f"{META}serverInfo": _server_info()},
                **_can_be_kept(),
            )
        case "tools/list":
            return _done(tools=_tools_for(right), **_can_be_kept())
        case "tools/call":
            return _call(cal, params, who, right, log_fault)
        case "initialize":
            return _greeting_of_older(params)
        case "ping" if is_older:
            return {}
    raise Fault(NO_METHOD, f"this server has no method {line(method, 80)}")


def _check_version(params):
    meta = params.get("_meta")
    if not isinstance(meta, dict) or f"{META}protocolVersion" not in meta:
        raise Fault(WRONG_PARAMS, f"_meta needs {META}protocolVersion, for example {NEWEST}")
    version = meta[f"{META}protocolVersion"]
    if version != NEWEST:
        data = {"supported": [NEWEST, *OLDER], "requested": line(version, 40)}
        raise Fault(OTHER_VERSION, "Unsupported protocol version", data)
    if not isinstance(meta.get(f"{META}clientCapabilities"), dict):
        raise Fault(WRONG_PARAMS, f"_meta needs {META}clientCapabilities, for example {{}}")


def _check_headers(headers, method, params):
    """They repeat a part of the message. A proxy can decide with them, so both must say the same."""
    if headers is None:
        return
    in_message = {"MCP-Protocol-Version": NEWEST, "Mcp-Method": method}
    if method == "tools/call":
        in_message["Mcp-Name"] = params.get("name")
    for name, value in in_message.items():
        if _decoded(headers.get(name)) != value:
            raise Fault(OTHER_HEADERS, f"the header {name} must say the same as the message")


def _decoded(value):
    """A name that is not plain ASCII comes as =?base64?...?=."""
    if value and value.startswith("=?base64?") and value.endswith("?="):
        try:
            return base64.b64decode(value[len("=?base64?") : -len("?=")], validate=True).decode()
        except ValueError:
            return None
    return value


def _greeting_of_older(params):
    wanted = params.get("protocolVersion")
    return {
        "protocolVersion": wanted if wanted in OLDER else OLDER[0],
        "capabilities": {"tools": {}},
        "serverInfo": _server_info(),
        "instructions": INSTRUCTIONS,
    }


def _server_info():
    return {"name": "secretary-calendar", "title": "Secretary Calendar", "version": VERSION}


def _done(**fields):
    return {"resultType": "complete", **fields}


def _can_be_kept():
    return {"ttlMs": SECONDS_TO_KEEP * 1000, "cacheScope": "private"}


def _tools_for(right):
    return [
        {
            "name": schema["name"],
            "title": TITLES[schema["name"]],
            "description": schema["description"],
            "inputSchema": schema["parameters"],
            "annotations": {
                "readOnlyHint": schema["name"] in ONLY_READ,
                "destructiveHint": False,
                "openWorldHint": False,
            },
        }
        for schema in tools.OVER_MCP
        if rights.has(right, rights.OF_TOOL[schema["name"]])
    ]


def _call(cal, params, who, right, log_fault):
    name = str(params.get("name"))
    if name not in rights.OF_TOOL:
        raise Fault(WRONG_PARAMS, f"Unknown tool: {line(name, 80)}")
    is_error = False
    try:
        rights.check_tool(right, name)
        given = tools.run(cal, name, params.get("arguments"), who, may_write=right == "write")
        found = {"about": ABOUT, **given}
    except Wrong as problem:
        is_error = True
        found = {"error": str(problem)}
    except Exception:
        log_fault()
        is_error = True
        found = {"error": "The calendar has an error with these arguments. Its log says more."}
    return _done(content=[{"type": "text", "text": json.dumps(found, ensure_ascii=False)}], isError=is_error)


def talk(cal, who, right, source, target):
    """One message on each line, until the other program closes its end."""
    is_older = False
    while text := source.readline(MOST_BYTES + 1):
        if len(text) > MOST_BYTES:
            raise SystemExit(f"a message is larger than {MOST_BYTES:,} bytes")
        if not text.strip():
            continue
        try:
            message = json.loads(text)
        except (ValueError, RecursionError):
            given = error(Fault(NOT_JSON, "this is not JSON"))
        else:
            given = answer(cal, message, who, right, is_older)
            is_older = is_older or _begins_older(message)
        if given is not None:
            target.write(json.dumps(given).encode() + b"\n")
            target.flush()


def _begins_older(message):
    return isinstance(message, dict) and message.get("method") == "initialize"


def main():
    parser = argparse.ArgumentParser(prog="core.mcp")
    parser.add_argument("--data", required=True, help="the folder of the calendar, with the file data.db")
    parser.add_argument("--name", default="assistant", help="the name of this program in the calendar")
    parser.add_argument("--right", choices=rights.RIGHTS, default="propose")
    args = parser.parse_args()
    file = pathlib.Path(args.data) / "data.db"
    if not file.is_file():
        raise SystemExit(f"There is no calendar in {args.data}: the file data.db is missing.")
    try:
        cal = Calendar(file, zone=os.environ.get("CALENDAR_ZONE"))
        talk(cal, f"agent:{line(args.name, 40)}", args.right, sys.stdin.buffer, sys.stdout.buffer)
    except Wrong as problem:
        raise SystemExit(f"The calendar cannot open its data: {problem}") from None
    except (BrokenPipeError, KeyboardInterrupt):
        os._exit(0)  # the other program is gone. A normal end tries to write to it one more time


if __name__ == "__main__":
    main()

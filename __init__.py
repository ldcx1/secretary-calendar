"""The part of the plugin that Hermes loads: the tools of the agents, and the calls of the page that need Hermes.

All of the calendar is in `core`, which does not know Hermes."""

import os
import pathlib

from .core import host_calls, remind, talk, tools
from .core.calendar import Calendar
from .core.clock import Wrong
from .host import Host

NAME = "secretary-calendar"
NEEDS = ("register_tool", "register_rpc", "register_hook", "dispatch_tool", "llm")
YOU = "you"


def register(ctx):
    check_hermes(ctx)
    for schema in tools.SCHEMAS:
        ctx.register_tool(name=schema["name"], toolset=NAME, schema=schema, handler=tool_handler(schema["name"]))
    ctx.register_hook("pre_llm_call", facts_for_the_agent)
    host = Host(ctx)
    for name in host_calls.CALLS:
        ctx.register_rpc(name, page_handler(host, name))


def check_hermes(ctx):
    """The manifest names the version. A Hermes that does not know its own version does not check it."""
    missing = [name for name in NEEDS if not hasattr(ctx, name)]
    if missing:
        raise RuntimeError(
            f"The calendar needs Hermes 1.0.8 or newer. This one has no {', '.join(missing)}. "
            "Nothing was started, and your data is not touched."
        )


def data_folder():
    """One calendar for all agents: it is in the root home of Hermes, as the Kanban boards are."""
    from hermes_constants import get_default_hermes_root

    in_hermes = pathlib.Path(get_default_hermes_root()) / "plugin-data" / NAME
    folder = pathlib.Path(os.environ.get("CALENDAR_DATA") or in_hermes)
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    return folder


def open_calendar():
    return Calendar(data_folder() / "data.db", zone=os.environ.get("CALENDAR_ZONE"))


def agent_name():
    """The agent that asks. "default" is the agent of the root home."""
    from hermes_constants import get_hermes_home

    home = pathlib.Path(get_hermes_home())
    return home.name if home.parent.name == "profiles" else "default"


def tool_handler(name):
    def handler(args, **context):
        cal = open_calendar()
        session = context.get("conversation_id") or context.get("session_id")
        return tools.call(cal, name, args, f"agent:{agent_name()}", talk.about(cal, session))

    return handler


def facts_for_the_agent(session_id=None, platform="", **context):
    """What the agent reads together with the question. In a talk that was opened with "Discuss": the facts of the
    calendar. In the Matrix room of the reminders: the last reminders. In all other chats: nothing."""
    cal = open_calendar()
    if platform == "matrix":
        from gateway.session_context import get_session_env

        return remind.facts(cal, get_session_env("HERMES_SESSION_CHAT_ID", ""))
    return talk.facts(cal, session_id)


def page_handler(host, name):
    """An error that a person can read is an answer, not a fault of the plugin."""

    def handler(params, **context):
        data = params if isinstance(params, dict) else {}
        try:
            answer = host_calls.call(open_calendar(), host, name, data, YOU)
        except Wrong as error:
            return {"error": str(error)}
        # The page asks each agent of Hermes for its own name: only one with the calendar can answer.
        return {**answer, "agent": agent_name()} if name == "can" else answer

    return handler

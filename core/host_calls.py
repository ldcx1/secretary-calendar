"""The calls of the page that need the program around the calendar (host.py).

In Hermes ../__init__.py answers them, and without Hermes serve.py does."""

from . import cards, talk, tools, work
from .clock import Wrong
from .fields import body, line
from .host import agents_of, new_talk, words_of


def can(cal, host, data, who):
    """What this host has. The page shows only what works."""
    has_board = host.board is not None and host.board.works()
    return {
        "name": host.name,
        "model": host.model is not None,
        "agents": agents_of(host),
        "board": has_board,
        "later": has_board and host.board.later(),
        "talk": host.talk is not None,
    }


def links_for_the_board(cal, host, data, who):
    return {"links": cards.links(cal), "clock": cal.settings()["clock"], "today": str(cal.now().date())}


CALLS = {
    "can": can,
    "assign": lambda cal, host, data, who: work.assign(cal, host, data, who),
    "stop": lambda cal, host, data, who: work.stop(cal, str(data.get("id")), who),
    "cards": lambda cal, host, data, who: cards.page(cal, _board(host), data),
    "links": links_for_the_board,
    "look": lambda cal, host, data, who: cards.look(cal, _board(host), data, who),
    "later": lambda cal, host, data, who: work.later(cal, _board(host), data),
    "halt": lambda cal, host, data, who: work.halt(cal, _board(host), str(data.get("id")), who),
}


def call(cal, host, name, data, who):
    if name not in CALLS:
        raise LookupError(name)
    return CALLS[name](cal, host, data, who) or {}


def _board(host):
    if host.board is None:
        raise Wrong("there is no board here")
    return host.board


def talk_call(cal, host, data):
    """The calls of "Discuss": {do: create|read|send|stop|drop, agent, session, title, text}. The host keeps the words.
    With each question the calendar gives it the facts, and the tools of this talk."""
    if host.talk is None:
        raise Wrong("there is no agent here to talk with")
    agent = line(data.get("agent"), 64)
    session = line(data.get("session"), 200)
    match data.get("do"):
        case "create":
            return {"session": new_talk(host, agent, line(data.get("title"), 200))}
        case "read":
            return words_of(host, agent, session)
        case "send":
            _send_question(cal, host, agent, session, body(data.get("text")))
        case "stop":
            host.talk.stop(agent, session)
        case "drop":
            host.talk.drop(agent, session)
        case _:
            raise LookupError(data.get("do"))
    return {}


def _send_question(cal, host, agent, session, text):
    about = talk.about(cal, session)
    if not about:  # in a talk an agent only proposes, and without a talk nothing says so to the tools
        raise Wrong("this is no talk of the calendar")

    def use_tool(name, args):
        return tools.call(cal, name, args, f"agent:{agent}", about)

    host.talk.send(agent, session, text, talk.facts(cal, session), use_tool)

"""What the program around the calendar can give. docs/host.md describes each part for a person who builds one.

Each part can be missing. Then the page does not show what needs it. Hermes is one host (../host.py), and
../examples/small_host.py is another one."""

import threading

from .clock import Wrong

METHODS = {
    "board": ("works", "later", "boards", "cards", "card", "card_new", "card_stop"),
    "talk": ("create", "read", "send", "stop", "drop"),
}


class Host:
    name = "this program"  # as the page calls it
    model = None  # model(instructions, data, schema): one answer of a language model
    agents = None  # agents(): [{"name", "is_default", "off"}]
    board = None  # the cards of the agents
    talk = None  # the talks behind "Discuss"

    def background(self, function):
        """Run an order for the model beside the request that started it."""
        threading.Thread(target=function, name="calendar-order", daemon=True).start()


def check(host):
    """A mistake in the class of a stranger stops the start with one sentence. Later the page would only miss a part."""
    if isinstance(host, type):
        raise Wrong(f"give the host as an object: {host.__name__}() and not {host.__name__}")
    for name in ("model", "agents", "background"):
        method = getattr(host, name, None)
        if method is not None and not callable(method):
            raise Wrong(f"{name} of the host must be a method")
    for name, methods in METHODS.items():
        part = getattr(host, name, None)
        if isinstance(part, type):
            raise Wrong(f"{name} of the host must be an object: {part.__name__}() and not {part.__name__}")
        missing = [method for method in methods if not callable(getattr(part, method, None))]
        if part is not None and missing:
            raise Wrong(f"{name} of the host has no method {', '.join(missing)}: see docs/host.md")


def agents_of(host):
    """The agents in full. Without a word about it, the first one is the default agent."""
    if host.agents is None:
        return None
    given = host.agents()
    if not isinstance(given, list) or not all(isinstance(agent, dict) and agent.get("name") for agent in given):
        raise TypeError('agents() must give a list such as [{"name": "echo", "is_default": True}]')
    has_default = any(agent.get("is_default") for agent in given)
    return [
        {**agent, "is_default": bool(agent.get("is_default")) or (number == 0 and not has_default)}
        for number, agent in enumerate(given)
    ]


def new_talk(host, agent, title):
    session = host.talk.create(agent, title)
    if not session or not isinstance(session, str):
        raise TypeError("create() must give the name of the talk, a text")
    return session


def words_of(host, agent, session):
    """What was said in a talk. A wrong form is an error in the log, and not an empty talk on the page."""
    said = host.talk.read(agent, session)
    messages = said.get("messages") if isinstance(said, dict) else None
    if not isinstance(messages, list) or not all(isinstance(one, dict) and "role" in one for one in messages):
        raise TypeError('read() must give {"messages": [{"role": "user", "content": "..."}], "running": False}')
    return {"running": False, **said}

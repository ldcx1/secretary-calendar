"""What Hermes gives to the calendar (core/host.py): the agents, a model, a thread, and the Kanban board.

The page asks Hermes itself for the talks: web/src/hermes/."""

import contextvars
import json
import threading

from . import board
from .core.clock import Wrong
from .core.fields import line
from .core.host import Host as AnyHost

LIMITS_AS_WORDS = {
    "maxLength": "at most {} letters",
    "maxItems": "at most {} entries",
    "minimum": "{} or more",
    "maximum": "{} or less",
}
SECONDS_FOR_AN_ANSWER = 900


def schema_without_limits(schema):
    """The same schema with its limits as words. Hermes throws an answer away that is one letter too long, and
    core/ask_model.py can cut it."""
    if isinstance(schema, list):
        return [schema_without_limits(part) for part in schema]
    if not isinstance(schema, dict):
        return schema
    out = {key: schema_without_limits(value) for key, value in schema.items() if key not in LIMITS_AS_WORDS}
    words = [text.format(schema[limit]) for limit, text in LIMITS_AS_WORDS.items() if limit in schema]
    if words:
        out["description"] = ", ".join(words)
    return out


class Host(AnyHost):
    name = "Hermes"

    def __init__(self, ctx):
        self.ctx = ctx
        self.board = Board(ctx)

    def agents(self):
        """Each profile of Hermes is an agent. When a list says which ones get cards, all others are off."""
        from hermes_cli.profiles import list_profile_names

        at_work = board.agents_at_work()
        return [
            {
                "name": name,
                "is_default": name == "default",
                "off": name != "default" and at_work is not None and name not in at_work,
            }
            for name in list_profile_names()
        ]

    def model(self, instructions, data, schema):
        """One answer of the language model: a dict, or a text when Hermes could not read it."""
        answer = self.ctx.llm.complete_structured(
            instructions=instructions,
            input=[{"type": "text", "text": data}],
            json_schema=schema_without_limits(schema),
            schema_name="calendar",
            purpose="calendar",
            temperature=0.2,
            max_tokens=4000,
            timeout=SECONDS_FOR_AN_ANSWER,
        )
        return answer.text if answer.parsed is None else answer.parsed

    def background(self, function):
        """Run a function in a thread, with the agent and the rights of this call."""
        run_with_these_rights = contextvars.copy_context().run
        threading.Thread(
            target=run_with_these_rights, args=(function,), name="secretary-calendar-assign", daemon=True
        ).start()


class Board:
    """board.py reads the boards. Each change goes through a tool of the board."""

    boards = staticmethod(board.boards)
    cards = staticmethod(board.cards)
    card = staticmethod(board.card)

    def __init__(self, ctx):
        self.ctx = ctx

    def works(self):
        """Without a board "Do it" is off, and all the rest works."""
        try:
            self._board_tool("kanban_list", limit=1)
        except Exception:
            return False
        return True

    def later(self):
        """Can this Hermes start a card at a time?"""
        try:
            from tools.registry import registry

            return "until" in registry.get_schema("kanban_schedule")["parameters"]["properties"]
        except Exception:
            return False

    def card_new(self, agent, slug, title, body, wait=False):
        """Make a card. It gives (id of the card, slug of its board).
        With `wait` the card is blocked from its first moment. So no agent takes it before it has its start."""
        if not slug:
            from hermes_cli.kanban_db import get_current_board

            slug = get_current_board()
        card = self._board_tool(
            "kanban_create",
            title=title,
            body=body,
            assignee=agent,
            board=slug,
            initial_status="blocked" if wait else None,
        )
        return card["task_id"], slug

    def card_at(self, slug, key, moment, again):
        """An agent starts the card at this moment. `again`: the card has a planned start already."""
        if again:
            # The board gives a start only to a card that has none.
            self.card_go(slug, key)
        try:
            self._board_tool("kanban_schedule", task_id=key, board=slug, until=moment)
        except Wrong:
            if again:
                # It lost its old start. Without a block an agent would begin at once.
                self._block(slug, key, "The calendar could not give it a new start.", "needs_input")
            raise

    def card_go(self, slug, key):
        """An agent can start the card at once."""
        self._board_tool("kanban_unblock", task_id=key, board=slug)

    def card_stop(self, slug, card, why):
        """After this no agent goes on with the card. On the board it is blocked, with the reason."""
        status = card["status"]
        no_agent_works_on_it = status in ("blocked", "triage")
        if no_agent_works_on_it:
            return
        if status == "todo":
            # It waits for another card. The board can only park it.
            self._board_tool("kanban_schedule", task_id=card["id"], board=slug, reason=why)
            return
        if status == "scheduled":
            # The board blocks only a card that is ready or runs.
            self.card_go(slug, card["id"])
        # Two blocks of one kind, one after the other, send a card to "triage". There Hermes can start agents again.
        another_kind = "capability" if card["kind"] == "needs_input" else "needs_input"
        self._block(slug, card["id"], why, another_kind)

    def _block(self, slug, key, reason, kind):
        self._board_tool("kanban_block", task_id=key, board=slug, reason=reason, kind=kind)

    def _board_tool(self, name, **args):
        given = {key: value for key, value in args.items() if value is not None}
        answer = self.ctx.dispatch_tool(name, given)
        if isinstance(answer, str):
            answer = json.loads(answer)
        if not isinstance(answer, dict):
            raise Wrong("the board says: no answer")
        if answer.get("error"):
            raise Wrong(f"the board says: {line(answer['error'], 200)}")
        return answer

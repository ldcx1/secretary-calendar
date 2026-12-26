"""A false Kanban board, as ../board.py reads the real one, with the changes that ../host.py makes there.
tests/hermes/cards.py looks at the real board. As a program it is the small web server of the calendar with this board
behind its page:

  python3 -m tests.board --data FOLDER --port 9102 [--sample] [--boards none|broken|old]"""

import argparse
import itertools
import json
import pathlib

from core import clock, sample, serve
from core.clock import Wrong
from core.host import Host as AnyHost

AGENTS = ("default", "writer", "helper")


class Board:
    def __init__(self, zone="Europe/Athens"):
        self.zone = zone
        self.all = {}
        self.names = {}
        self.numbers = itertools.count(1)
        self.broken = False

    def at(self, text):
        return int(clock.to_wall(text).replace(tzinfo=clock.zone(self.zone)).timestamp())

    def make(self, slug, name=None):
        self.all[slug] = {}
        self.names[slug] = name or slug.capitalize()

    def put(
        self,
        slug,
        title,
        agent="writer",
        status="ready",
        runs=(),
        result="",
        why="",
        asks=None,
        since=None,
        until=None,
    ):
        """`runs`: [(start, end or None, state)] with times on the wall."""
        key = f"t_{next(self.numbers):04}"
        self.all[slug][key] = {
            "id": key,
            "title": title,
            "agent": agent,
            "status": status,
            "kind": None,
            "until": until and self.at(until),
            "asks": asks,
            "since": since and self.at(since),
            "why": why,
            "result": result,
            "runs": [
                {
                    "id": next(self.numbers),
                    "agent": agent,
                    "start": self.at(start),
                    "end": end and self.at(end),
                    "state": state,
                    "said": result if state == "completed" else why,
                }
                for start, end, state in runs
            ],
        }
        return key

    def forget(self, slug, key=None):
        if key:
            del self.all[slug][key]
        else:
            del self.all[slug]

    # These three are as in board.py

    def boards(self):
        if self.broken:
            raise AttributeError("no list_boards")
        return [{"slug": slug, "name": self.names[slug]} for slug in self.all]

    def cards(self, slug, since=0):
        return [
            card
            for card in self.all[slug].values()
            if card["status"] not in ("done", "archived")
            or any(run["end"] is None or run["end"] >= since for run in card["runs"])
        ]

    def card(self, slug, key):
        return self.all.get(slug, {}).get(key)

    # And these are as in ../host.py

    can_wait = True

    def works(self):
        return bool(self.all)

    def later(self):
        return self.can_wait

    def card_new(self, agent, slug, title, body, wait=False):
        slug = slug or next(iter(self.all))
        key = self.put(slug, title, agent, "blocked" if wait else "ready")
        self.card(slug, key)["body"] = body
        return key, slug

    def card_at(self, slug, key, moment, again):
        if again:
            self.card_go(slug, key)
        until = int(clock.datetime.fromisoformat(moment).timestamp())
        self.move(slug, key, "scheduled", "todo", "ready", "running", "blocked", until=until)

    def card_go(self, slug, key):
        self.move(slug, key, "ready", "blocked", "scheduled")

    def card_stop(self, slug, card, why):
        if card["status"] == "scheduled":
            self.card_go(slug, card["id"])
        since = self.at("2026-12-24T10:20")
        self.move(slug, card["id"], "blocked", "ready", "running", asks="question", why=why, since=since)

    def move(self, slug, key, status, *allowed, **more):
        """As the tools of the real board: a card changes only from some states, and loses what it had asked."""
        card = self.card(slug, key)
        if not card or card["status"] not in allowed:
            raise Wrong(f"the board says: {key} is {card and card['status']}")
        card.update({"status": status, "until": None, "asks": None, "since": None, "why": "", **more})


class Host(AnyHost):
    """The program around the calendar, with a false board. `answers` are what the model says, one after the other, and
    `asked` is what it was asked."""

    name = "Hermes"

    def __init__(self, board, answers=()):
        self.board = board
        self.answers = list(answers)
        self.asked = []

    def agents(self):
        return [{"name": agent, "is_default": agent == "default"} for agent in AGENTS]

    def background(self, function):
        function()

    def model(self, instructions, data, schema):
        self.asked.append((instructions, data))
        if not self.answers:
            raise RuntimeError("no model here")
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


def fill(board):
    """Some agents at work around the days of the sample."""
    today = clock.now(board.zone).date()
    yesterday = today - clock.timedelta(days=1)
    before_yesterday = today - clock.timedelta(days=2)
    tomorrow = today + clock.timedelta(days=1)
    board.make("default", "Studio")
    board.make("books", "Books")
    board.put(
        "default",
        "Compare three printers for the zine",
        "helper",
        "done",
        [(f"{yesterday}T02:00", f"{yesterday}T02:52", "completed")],
        "Printer B is the best one for thick paper.\n"
        "It needs 5 days, and it costs 180 for 100 copies.\n"
        "The table with all prices is in the folder “zine”.",
    )
    _fill_with_invoices(board, today)
    board.put(
        "default",
        "Make small pictures for the shop",
        "helper",
        "done",
        [(f"{today}T05:10", f"{today}T06:40", "completed")],
        "24 pictures are ready.",
    )
    started = [(f"{today}T09:35", None, "running")]
    board.put("default", "Look for old articles about river mills", "writer", "running", started)
    _fill_with_cards_that_wait(board, today, yesterday, before_yesterday)
    board.put("default", "Copy the photos to the archive", "helper", "scheduled", until=f"{tomorrow}T02:00")


def _fill_with_invoices(board, today):
    """Many short runs, one after the other."""
    hours = (
        ("03:05", "03:09"),
        ("03:11", "03:16"),
        ("03:20", "03:24"),
        ("03:27", "03:33"),
        ("03:38", "03:41"),
        ("03:44", "03:52"),
    )
    for number, (start, end) in enumerate(hours, 1):
        runs = [(f"{today}T{start}", f"{today}T{end}", "completed")]
        board.put("default", f"Read the invoice number {number}", "helper", "done", runs, "It is paid.")


def _fill_with_cards_that_wait(board, today, yesterday, before_yesterday):
    board.put(
        "default",
        "Which photo goes on the cover?",
        "writer",
        "blocked",
        [(f"{yesterday}T21:10", f"{yesterday}T21:48", "blocked")],
        why="Two photos fit: the mill in winter, or the old bridge. Which one do you want?",
        asks="question",
        since=f"{yesterday}T21:48",
    )
    board.put(
        "books",
        "Check the quotes of chapter two",
        "writer",
        "blocked",
        [(f"{before_yesterday}T23:00", f"{before_yesterday}T23:20", "gave_up")],
        why="The library did not answer five times.",
        asks="gave_up",
        since=f"{before_yesterday}T23:20",
    )
    board.put(
        "books",
        "Write the text for the back cover",
        "writer",
        "review",
        [(f"{today}T07:20", f"{today}T07:55", "review_requested")],
        "Here are two versions. The second one is shorter.",
        why="Here are two versions. The second one is shorter.",
        asks="review",
        since=f"{today}T07:55",
    )


DOOR = b"window.calendar_door = { board: () => { window.went_to_the_board = true } }"


class Handler(serve.Handler):
    def file(self, path):
        if path == "/calendar_door.js":
            return self.out(200, DOOR, "text/javascript")
        if path in ("/", "/index.html"):
            page = (serve.WEB / "index.html").read_bytes()
            page = page.replace(b"<head>", b'<head><script src="/calendar_door.js"></script>', 1)
            return self.out(200, page, "text/html")
        return super().file(path)

    def do_POST(self):
        if self.path != "/board":
            return self.handle_any()
        name, *given = self.body()  # a test changes the board from outside, as an agent does
        named = given.pop() if isinstance(given[-1], dict) else {}
        self.say(200, {"done": getattr(self.server.host.board, name)(*given, **named)})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--sample", action="store_true")
    parser.add_argument("--boards", default="some")
    options = parser.parse_args()
    server = serve.Server(("127.0.0.1", options.port), pathlib.Path(options.data), login=False)
    server.RequestHandlerClass = Handler
    cal = server.calendar()
    if options.sample:
        sample.fill(cal)
    board = Board(cal.zone)
    if options.boards != "none":
        fill(board)
    board.broken = options.boards == "broken"
    board.can_wait = options.boards != "old"
    server.host = Host(board)
    print(json.dumps({"port": options.port}), flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()

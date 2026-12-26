"""A stand-in for a language model (the interface "chat completions"). It is no model: it knows the orders of the menu
"Assign", some questions in a talk of the calendar, and two in a chat. For tests and pictures only."""

import json
import os
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SECONDS_TO_THINK = float(os.environ.get("THINK", "2"))
RANK = {"high": 0, "medium": 1, "low": 2, "none": 3}

WEBSITE = {
    "title": "Repair the website of the bakery",
    "steps": ["Write the texts of the start page", "Choose five pictures", "Repair the contact form"],
    "minutes": 120,
    "tags": ["web"],
    "why": "The title named three jobs. The steps separate them.",
}
BLOCKS = [
    {"title": "Sort out the bad ones", "minutes": 45, "part": "morning", "why": "A quiet start."},
    {
        "title": "Make the albums",
        "minutes": 90,
        "part": "afternoon",
        "why": "The longest block goes where the most time is free.",
    },
    {"title": "Send two albums to the family", "minutes": 30, "part": "any", "why": "A last look with fresh eyes."},
]
GIFT = {
    "title": "Choose a gift for Mira",
    "days_before": 1,
    "why": "She likes film cameras and long walks.",
    # The scarf is in the details of the day already: the calendar leaves it out.
    "ideas": [
        "Three rolls of film for her camera",
        "Dark chocolate from the small shop",
        "A green scarf",
        "A map of walks along the river",
        "An album for her prints",
    ],
}


def order(text):
    """An answer to "enhance", "plan", "rearrange" or "prepare". It fits the schema, as a good model does."""
    facts = json_in(text[text.rindex("\n{\n") :])
    time.sleep(15 if "take your time" in text.lower() else SECONDS_TO_THINK)
    if "known_tags" in facts:
        return enhance(facts["task"]["title"])
    if "special_day" in facts:
        return prepare(facts["special_day"]["title"])
    days = list(facts.get("days", {}))
    if "task" in facts:
        return {"blocks": [{**block, "day": days[min(n, len(days) - 1)]} for n, block in enumerate(BLOCKS)]}
    return rearrange(facts["tasks"], days)


def enhance(title):
    if "website" in title:
        return WEBSITE
    return {
        "title": title[:1].upper() + title[1:],
        "steps": ["Look at what is there", "Do the first part", "Check it"],
        "minutes": 45,
        "why": "Small steps are easier to start.",
    }


def prepare(title):
    if "Mira" in title:
        return GIFT
    return {
        "title": f"Prepare: {title}",
        "ideas": ["Make a list", "Pack the bag"],
        "days_before": 2,
        "why": "Two days are enough.",
    }


def rearrange(tasks, days):
    keys = sorted(tasks, key=lambda key: RANK[tasks[key]["priority"]])
    if not days:
        return {"order": keys, "why": "What matters most stands first."}
    places = []
    for n, key in enumerate(keys):
        important = RANK[tasks[key]["priority"]] < 2
        why = "It is important, so it comes early." if important else "It fits after the important work."
        day = days[min(n // 2, len(days) - 1)]
        places.append({"id": key, "day": day, "part": "any" if n % 2 else "morning", "why": why})
    return {"order": places}


def chat(messages, tools):
    """The next step of a chat. Hermes shows the tools of a plugin directly, or behind its tool "tool_call"."""
    step = talk(messages)
    if "tool" not in step or step["tool"] in tools:
        return step
    if "tool_call" in tools:
        return use("tool_call", name=step["tool"], arguments=step["args"])
    return say(f"The tool {step['tool']} is not here.")


def talk(messages):
    last = max((i for i, message in enumerate(messages) if message["role"] == "user"), default=0)
    asked = text_of(messages[last])
    results = [text_of(message) for message in messages[last:] if message["role"] == "tool"]
    if "[The calendar: facts" in asked:
        question, _, facts = asked.partition("[The calendar: facts")
        return discuss(question.lower(), results, facts)
    if "lamp" in asked.lower():
        return find_an_hour_for_the_lamp(results)
    if "saturday" in asked.lower():
        if results:
            return say("Saturday is at home. You water the plants.")
        return use("calendar_show", **{"from": "2026-12-26"})
    return say("This is a stand-in for a model. It knows only a few questions.")


def find_an_hour_for_the_lamp(results):
    if not results:
        return use("calendar_tasks", text="lamp")
    if len(results) > 1:
        return say("I proposed Saturday, 11:00. Say yes or no in the calendar.")
    found = re.search(r"item:[\w-]+", results[0])
    place = {
        "do": "place",
        "owner": found[0] if found else "item:none",
        "start": "2026-12-26T11:00",
        "end": "2026-12-26T11:30",
        "why": "You are at home, and the morning is free.",
    }
    return use("calendar_change", title="Fix the lamp on Saturday", changes=[place])


def discuss(asked, results, text):
    """A talk that was opened with "Discuss". It uses only the facts that came with the question, as a model does."""
    facts = json_in(text[text.index("\n{") :])
    about = about_what(facts)
    free = re.findall(r"^- (\w+) (\S+?)(?: \(today\))?\. Place: .*? Free: (.*?)\. There", text, re.M)
    if any(word in asked for word in ("postpone", "later", "early")):
        return postpone(about, free, facts["now"][:10], results)
    if "best time" in asked:
        lines = "\n".join(f"- {name}, {hours.split(',')[0]}" for name, _, hours in free[1:4] if hours[:2].isdigit())
        return say(f"In the morning, when you have a long free time:\n\n{lines}\n\nShall I propose the first one?")
    if "shorter" in asked and about.get("from") and about.get("to"):
        return shorten(about, results)
    if "slept" in asked:
        return say("I cannot see how you slept. When you tell me that you are tired, I look for an hour after 10:00.")
    if "all tools" in asked:
        return say(results[-1][:200]) if results else use("calendar_undo")
    return say(f"This is about: {about['title']}. Ask me when it can wait, or when the best time is.")


def about_what(facts):
    if isinstance(facts["about"], dict):
        return facts["about"]
    line = next(iter(facts.get("proposal", {}).get("lines", [])), {})
    return {"title": "this", "owner": line.get("owner"), "key": line.get("key")}


def postpone(about, free, today, results):
    quiet = ((name, day, hours[:5]) for name, day, hours in free[2:] if hours[:2].isdigit())
    name, day, start = next(quiet, ("Monday", today, "10:00"))
    if results:
        return say(
            f"**{name}, {start}.** That is the first quiet hour after today, and nothing else needs it. "
            "I proposed it: say yes or no below."
        )
    end = clock_of(minutes_of(start) + (about.get("minutes") or 30))
    return move(about, f"{day}T{start}", f"{day}T{end}", "The first quiet hour after today.")


def shorten(about, results):
    if results:
        return say("Half of the time is enough for a first step. I proposed it.")
    day = about["from"][:10]
    start, end = minutes_of(about["from"][11:16]), minutes_of(about["to"][11:16])
    half = clock_of(start + max(5, (end - start) // 2))
    return move(about, about["from"], f"{day}T{half}", "Half of the time for a first step.")


def move(about, start, end, why):
    change = {"do": "place", "owner": about["owner"], "start": start, "end": end, "why": why}
    if about.get("key") not in (None, "", "new"):
        change["key"] = about["key"]
    return use("calendar_change", title=f"Move: {about['title']}"[:60], changes=[change])


def say(text):
    return {"say": text}


def use(tool, **args):
    return {"tool": tool, "args": args}


def minutes_of(clock):
    return int(clock[:2]) * 60 + int(clock[3:])


def clock_of(minutes):
    return f"{minutes // 60:02}:{minutes % 60:02}"


def json_in(text):
    """The first object in a text. Words can stand behind it."""
    return json.JSONDecoder().raw_decode(text.lstrip())[0]


def text_of(message):
    content = message.get("content")
    if isinstance(content, str):
        return content
    return "\n".join(part.get("text", "") for part in content or [] if isinstance(part, dict))


class Model(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def do_GET(self):
        self.send_json({"object": "list", "data": [MODEL]})

    def do_POST(self):
        question = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        messages = question.get("messages") or []
        text = "\n".join(map(text_of, messages))
        is_order = "Schema name: calendar" in text
        if is_order:
            step = say(json.dumps(order(text)))
        else:
            step = chat(messages, {tool["function"]["name"] for tool in question.get("tools") or []})
        head = {"id": "x", "created": int(time.time()), "model": question.get("model", "")}
        if not question.get("stream"):
            return self.send_json({**head, **whole_answer(step)})
        if not is_order:
            time.sleep(SECONDS_TO_THINK / 2)
        self.send_stream({**head, "object": "chat.completion.chunk"}, step)

    def send_json(self, body):
        raw = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def send_stream(self, head, step):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Connection", "close")
        self.end_headers()
        for delta in deltas(step):
            self.send_piece({**head, "choices": [{"index": 0, "delta": delta, "finish_reason": None}]})
            time.sleep(0.03)
        self.send_piece(
            {**head, "choices": [{"index": 0, "delta": {}, "finish_reason": reason_of(step)}], "usage": USAGE}
        )
        self.wfile.write(b"data: [DONE]\n\n")
        self.close_connection = True

    def send_piece(self, piece):
        self.wfile.write(b"data: " + json.dumps(piece).encode() + b"\n\n")


MODEL = {"id": "stand-in", "object": "model", "owned_by": "test", "context_length": 131072}
USAGE = {"prompt_tokens": 100, "completion_tokens": 100, "total_tokens": 200}


def whole_answer(step):
    message = {"role": "assistant", "content": step.get("say", "")}
    if "tool" in step:
        message["tool_calls"] = [tool_call(step)]
    choice = {"index": 0, "message": message, "finish_reason": reason_of(step)}
    return {"object": "chat.completion", "choices": [choice], "usage": USAGE}


def deltas(step):
    """The answer in small pieces: four words at a time, then the call of a tool."""
    words = re.findall(r"\S+\s*", step.get("say", ""))
    for n in range(0, max(1, len(words)), 4):
        yield {"role": "assistant", "content": "".join(words[n : n + 4])}
    if "tool" in step:
        yield {"tool_calls": [{"index": 0, **tool_call(step)}]}


def tool_call(step):
    function = {"name": step["tool"], "arguments": json.dumps(step["args"])}
    return {"id": f"call_{time.time_ns()}", "type": "function", "function": function}


def reason_of(step):
    return "tool_calls" if "tool" in step else "stop"


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 4000), Model).serve_forever()

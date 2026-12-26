# Your own program around the calendar

The calendar runs inside Hermes, and it runs alone. It can also run inside your program: an agent system, a home server, a chat
program. Your program can give it a model, agents, a board with their tasks, and talks. Each part is optional. What needs a part
that you do not have is not on the page, or it is off and says why.

You write one Python class. The server of the calendar does all the rest: the page, the login, the data.

## The smallest one

A language model behind the usual chat address. With it, "Assign" can make a task clearer, plan it, and sort your days. Save this as
`my_host.py`:

```python
"""python3 my_host.py --data FOLDER --no-login"""

import json
import os
import urllib.request

from core import host, serve


class MyHost(host.Host):
    name = "My host"

    def model(self, instructions, data, schema):
        question = {
            "model": os.environ["MODEL"],
            "messages": [
                {"role": "system", "content": f"{instructions}\nThe JSON schema of the answer:\n{json.dumps(schema)}"},
                {"role": "user", "content": data},
            ],
            "response_format": {"type": "json_object"},
        }
        headers = {"Content-Type": "application/json", "Authorization": f"Bearer {os.environ.get('MODEL_KEY', '')}"}
        address = f"{os.environ['MODEL_ADDRESS']}/v1/chat/completions"
        request = urllib.request.Request(address, json.dumps(question).encode(), headers)
        with urllib.request.urlopen(request, timeout=600) as answer:
            return json.load(answer)["choices"][0]["message"]["content"]


if __name__ == "__main__":
    serve.main(MyHost())
```

```bash
export PYTHONPATH=/path/to/calendar
export MODEL_ADDRESS=http://127.0.0.1:8080 MODEL=my-model
python3 my_host.py --data data --no-login
```

It takes the same options as `python3 -m core.serve`. The page must be built one time: [Without Hermes](without-hermes.md).

[examples/small_host.py](../examples/small_host.py) has all parts in less than 100 lines, with stand-ins in the place of real systems:

```bash
python3 -m examples.small_host --data /tmp/try --sample --no-login
```

## Is it right?

The tests of the calendar run against your host too. They need no page and no data:

```bash
cd /path/to/calendar
PYTHONPATH=.:/path/to/your/folder \
  python3 -m tests.contract my_host.MyHost
```

They make the host one time for each test, with `MyHost()`. They ask your real model and your real board, and leave a card named "Compare
three printers" or "Copy the photos" there. They stop the first card at once, so an agent must not be ready in the same second. A part that you do not
have is skipped.

## The parts

Your class comes from `core.host.Host`. What you do not write stays `None`: the calendar has no such part.

| Part | What it is | What the page shows with it |
|---|---|---|
| `name` | A name, as you write it in a sentence | "They go to the model that My host uses." |
| `model(instructions, data, schema)` | One question to a language model | "Assign": make clearer, plan, sort |
| `agents()` | The names of your agents | Which agent does it, and the settings "Agents" |
| `board` | An object with the tasks of the agents | "Do it", the runs of the agents in the week, "Waits for you" |
| `talk` | An object with the talks | "Discuss" |
| `background(function)` | Runs an order for the model beside the request that started it. It is there already: a thread | |

The methods can be called from several threads at the same time. They can be slow: the page goes on.

**An error for the person:** raise `core.clock.Wrong("one sentence")`, and the page shows this sentence. For all other errors, the page
says that there is no answer, and the log has the reason.

### `model(instructions, data, schema)`

- `instructions`: what the model must do, for the place of the system. `data`: the question, JSON as a text. Keep the two apart: `data` has texts
  of other people. `schema`: the JSON schema of the answer.
- Give back a dict, or a text with JSON, also between ` ```json ` and ` ``` `. The calendar checks each field and cuts what is too long. So your model may be wrong.
- It becomes a proposal. A model never changes the calendar.

### `agents()`

`[{"name": "echo", "is_default": True}, {"name": "delta"}]`. A name has no space, and at most 64 letters. One agent is the default one. When
none says so, it is the first one.

An agent that does no work at the moment can have `"off": True`. Then "Assign" does not offer it. The default agent is never off.

### `board`

| Method | What it does |
|---|---|
| `works()` | `True` when the board can be used now. With `False`, "Do it" is off |
| `later()` | `True` when a card can start at a time. With `False` you need no `card_at` and no `card_go` |
| `boards()` | `[{"slug": "main", "name": "Main board"}]`. `slug` is the name in the program |
| `cards(slug, since)` | The cards that are open, or that ended after `since` |
| `card(slug, key)` | One card, or `None`. Also `None` for a board that is not there |
| `card_new(agent, slug, title, body, wait)` | Makes a card and gives `(key, slug)`. `slug` can be `None`: then you choose the board. With `wait` no agent may begin before `card_at` |
| `card_stop(slug, card, why)` | After this, no agent works on the card. `card` is the dict of `card()` |
| `card_at(slug, key, moment, again)` | The card starts at this moment, `2026-12-25T02:00:00+02:00`. `again`: it has a start already, and gets another one |
| `card_go(slug, key)` | The card can start now |

Times of a card are seconds since 1970, as `time.time()` gives them. A card has all of these fields:

| Field | What |
|---|---|
| `id`, `title`, `agent` | Texts |
| `status` | `triage todo scheduled ready running blocked review` are open. `done` and `archived` are not |
| `until` | With `scheduled`: when it starts. Else `None` |
| `asks`, `since`, `why` | When the card waits for the person: `question`, `review` or `gave_up`, since when, and the reason. Else `None`, `None`, `""` |
| `result` | What came out, or `""` |
| `runs` | When an agent worked: `[{"id", "agent", "start", "end", "state", "said"}]`. `end` is `None` while it works. `state` is `running`, `completed` or `blocked`. `id` is a name that no other run of the board has |

### `talk`

| Method | What it does |
|---|---|
| `create(agent, title)` | Begins a talk and gives its name, a text |
| `read(agent, session)` | `{"messages": [{"role": "user" or "assistant", "content": "..."}], "running": False}`. `running`: the agent still answers. A talk that is gone raises a `LookupError` (a `KeyError` is one) |
| `send(agent, session, text, facts, use_tool)` | Gives the question to the agent and comes back **at once**. The page looks with `read` each 3 seconds |
| `stop(agent, session)` | The agent stops. No answer to its question comes later |
| `drop(agent, session)` | Forgets the talk |

- `facts` is a text for your model with the entry, the days around it, and the rules for the agent. Put it before the question, for this one
  question. `read` must not give it back.
- `use_tool(name, arguments)` runs a tool of the calendar and gives a text with JSON. `core.tools.SCHEMAS` describes the tools. In a talk
  the agent only proposes. Use this function and not `core.tools`, because it knows which talk this is.

## What stays the same

All that stands on this page. A new version can have a new part or a new method, and your host goes on without it. A change that breaks a host has a line in
[CHANGES.md](../CHANGES.md). After an upgrade, run the tests above again: they are the tests of the new version.

## When something is wrong

| What you see | Why |
|---|---|
| `board of the host has no method works: see docs/host.md`, and the program ends | A method is missing, or a part is a class and no object |
| "Assign" and "Discuss" are not there | `agents()` or `works()` raised an error, or gave another form. The log has it |
| `there is no model here`, `there is no board here`, `there is no agent here to talk with` | Your class does not have this part. The page does not ask for it, but another program did |
| `The model answered, but not in the form that was asked for.` | The text was no JSON, or a field is missing. Give `schema` to your model |
| `No model answered (URLError). Look at the model in the settings of My host. The calendar works without one.` | `model()` raised an error. The log has all of it |
| `The calendar cannot read the boards.` | `boards()` raised an error. The log has it |
| No runs of the agents in the week | A field of a card is missing. The tests above name it |
| `this board cannot start a card at a time` | `later()` says no |
| "Discuss" waits without an end | `read()` says `running` for ever |
| "Discuss" loses the question | `read()` gave another form. The log says which one it must be |

## Without the server of the calendar

Your program can also bring its own server, as Hermes does. Then it calls two functions, and `dashboard/plugin_api.py` and `__init__.py` show how:

- `core.api.call(calendar, method, path, query, body)` for the addresses of [API.md](../API.md).
- `core.host_calls.call(calendar, host, name, data, "you")` for the calls that need the host.

Check the login and the origin of a request before you call them: they do not. `core.calendar.Calendar(file)` opens the data.

### The work that nobody asks for

The reminders, the copy in Google, and the end of orders that lost their program run in the background. The server of the calendar starts them.
With your own server, start them one time, as `dashboard/plugin_api.py` does. `open_calendar` is a function that gives a `Calendar`:

```python
from core import google, remind, work

work.start(open_calendar)
remind.start(open_calendar, board)  # the object with the tasks of the agents, or None
google.start(open_calendar)
```

**Each of them runs in one program only,** also when more programs have the same data open and start it. The first one takes the place. When it
ends, another one goes on within a minute. A second start in the same program replaces the first. So you can start them each time
when your program loads its code.

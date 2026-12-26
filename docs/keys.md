# A program with a key

A script, a clock on the wall, a watch: each program that can send an HTTP request can read your calendar, propose changes, or
write. [API.md](../API.md) has all addresses. For an AI, take [MCP](mcp.md): it has the same keys and less to learn.

## 1. Start the calendar

The server that runs alone answers to programs. [Without Hermes](without-hermes.md) says how to start it with a password. Only to
try it, on this computer:

```bash
python3 -m core.serve --data /tmp/try --sample --no-login
```

## 2. Make a key

Open the page: **Settings, Programs**. Give the program a name and a right.

- **Read** sees the whole calendar, with all notes.
- **Propose** can propose changes too. They wait until you say yes.
- **Write** changes your calendar at once. Take it only for a program that you wrote or that you trust. **Not for an AI**: a text
  in your calendar, for example an invitation, can trick it. With "propose" you see what it wants before it happens.

You see the key one time. Keep it as you keep a password. The calendar stores only a hash of it.

## 3. Ask

```bash
export CALENDAR_KEY=cal_...
curl -H "Authorization: Bearer $CALENDAR_KEY" \
  "http://127.0.0.1:9100/api/start"
```

The key belongs in this header, and never in the address (`?key=...`): each proxy writes addresses into its log. The calendar refuses it
there, and also in a header with another name (`X-API-Key`).

## A complete program

It shows your day, and then it proposes a walk. It needs only Python. Save this as `day.py`:

```python
import json
import os
import urllib.error
import urllib.request
from datetime import date, timedelta

ADDRESS = os.environ.get("CALENDAR", "http://127.0.0.1:9100")
KEY = os.environ["CALENDAR_KEY"]


def ask(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    headers = {"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}
    request = urllib.request.Request(f"{ADDRESS}/api{path}", data, headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=30) as answer:
            return json.load(answer)
    except urllib.error.HTTPError as problem:
        raise SystemExit(f"{problem.code}: {json.load(problem)['error']}") from None


today = ask("GET", "/start")["now"][:10]
tomorrow = date.fromisoformat(today) + timedelta(days=1)
for block in ask("GET", f"/range?from={today}&to={tomorrow}")["blocks"]:
    print("all day" if block["all_day"] else block["start"][11:], block["title"])

walk = {"title": "Walk", "start": f"{today}T21:00", "minutes": 30}
answer = ask("POST", "/proposals", {"title": "A walk", "changes": [{"do": "add", "item": walk, "why": "Fresh air"}]})
print("Proposed:", answer["proposal"], *answer["warnings"], *answer["refused"])
print("It is", ask("GET", f"/proposals/{answer['proposal']}")["state"])
```

Start it with `python3 day.py`. With a key that can only read, the last part says:

```text
403: this needs the right "propose", and here is only the right "read"
```

The proposal waits on the page, with the name of your key. Ask `GET /proposals/{id}` later: `state` is `closed` after the answer, and
each line is `used` or `refused`. `GET /proposals` lists the proposals of your key. Start the program again while the walk waits,
and you get the first proposal and no second one.

## When something is wrong

Each answer has a number and a sentence. [The table in API.md](../API.md#when-something-is-wrong) has all of them. The most common ones:

- **401 `this key is not valid`:** the key was removed, or a part of it is missing.
- **401 `sign in, or send a key: Authorization: Bearer cal_...`:** the header `Authorization` did not arrive. A proxy can take it away.
- **401 `send the key in this form, without quotes: Authorization: Bearer cal_...`:** the key stood in another header, or in another form.
- **403 `a key works in a program, and not in a web page`:** a page in a browser sent the request. A key in a page is a key for each
  visitor of this page. Let your own server ask.
- **No connection:** the server listens only on this computer until you start it with `--host`. For another computer, put a proxy with
  HTTPS before it. Over plain HTTP, everybody on the line can read the key.

## Remove a key

**Settings, Programs**, the bin beside its name, and **Remove it**. From this moment the key is refused. What the program did
stays, with its name in **Settings, Changes**, and you can undo it there. Its proposals that wait are closed. A new key with the same name
gets a number behind it: it is another program. A new password does not remove keys. When you put an old
copy of `data.db` back, the keys of that day are back too.

A computer was stolen? Remove its key, and look into "Changes".

## In Hermes

At the address of Hermes, a key of the calendar does not work, and there is no MCP. Hermes checks each request before the calendar sees it, and it
takes only its own logins. The calendar could make its keys a login of Hermes. But then they would open other parts of Hermes too, so it
does not do this.

What works: a second server on the same data, beside Hermes. It is only for the programs, and needs no page:

```bash
cd ~/.hermes/plugins/secretary-calendar
D=~/.hermes/plugin-data/secretary-calendar
python3 -m core.serve --data $D --set-password
python3 -m core.serve --data $D --port 9100 --no-reminders
```

Make the key in Hermes, in the settings of the calendar. It works at `http://127.0.0.1:9100`. The password is for the page of this
server. Take a good one, also if you never use that page. Hermes and this server can write at the same moment.

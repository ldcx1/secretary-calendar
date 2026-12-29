# An AI over MCP

[MCP](https://modelcontextprotocol.io) is the way in which AI programs use tools. The calendar is an MCP server with the tools that the
agents of Hermes have, and with `calendar_proposals`. So an AI on your desktop can read your week and propose changes. **It proposes,
and you say yes** on the page of the calendar.

| Tool | What it does | Right |
|---|---|---|
| `calendar_show` | Shows today or some days, with the free time | read |
| `calendar_tasks` | Finds tasks | read |
| `calendar_task` | One task with its note and steps | read |
| `calendar_plan` | Finds times for habits and tasks, with fixed rules | propose |
| `calendar_change` | Proposes new or changed tasks and events, and days at another place | propose |
| `calendar_undo` | Takes back its own last change | write |
| `calendar_proposals` | Shows what became of its own proposals | propose |

There are two ways. **On the same computer,** the AI program starts the calendar tools itself: no server, no key. **Over HTTP,** it asks
the server of the calendar, with a key.

## On the same computer

You need the folder with the code of the calendar and the folder with its data. Many AI programs read a file like this one. Save this
as `mcp.json`, or put `calendar` into the file that your program has:

```json
{
  "mcpServers": {
    "calendar": {
      "command": "python3",
      "args": ["-m", "core.mcp", "--data", "/path/to/data", "--name", "Desktop"],
      "env": { "PYTHONPATH": "/path/to/calendar" }
    }
  }
}
```

- `--data` is the folder with `data.db`. For the calendar in Hermes that is `~/.hermes/plugin-data/secretary-calendar`, and the code is
  in `~/.hermes/plugins/secretary-calendar`. Write the full path: `~` does not work in such a file.
- `--name` stands beside each proposal, so that you know who made it. Without it: `assistant`.
- `--right` is `read`, `propose` or `write`. Without it: `propose`. With `write` the AI changes the lists that have "may write"
  in **Settings, Agents**, and it can undo that. No list has it at the start. All other changes are proposals also then.

Try it without an AI: one message on one line, and the answer on the next one.

```bash
cd /path/to/calendar
echo '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":
{"name":"calendar_tasks","arguments":{"when":"today"},"_meta":
{"io.modelcontextprotocol/protocolVersion":"2026-07-28",
"io.modelcontextprotocol/clientCapabilities":{}}}}' |
  tr -d '\n' | python3 -m core.mcp --data /path/to/data
```

The page can be open at the same time, in Hermes too: both use the same file, and a proposal is on the page after some seconds.

**The right is a rule for the tools, and no wall.** The AI program runs with your account. When it can also open files or start programs,
it can open `data.db` itself. If you do not trust it so far, let it run on another computer or in a container, and use HTTP.

## Over HTTP

1. Start the server and make a key with the right "propose": [the first two steps here](keys.md).
2. Give your AI program the address and the key. Many programs read it like this:

```json
{
  "mcpServers": {
    "calendar": {
      "type": "http",
      "url": "http://127.0.0.1:9100/mcp",
      "headers": { "Authorization": "Bearer cal_..." }
    }
  }
}
```

- `/mcp` always needs a key, also when the server runs without a password.
- A program that can only sign in with a browser (OAuth) cannot use it: the calendar has only keys.
- An AI on the internet, for example in a chat page of a company, must reach your server. Then you need a name on the internet and HTTPS,
  and that company sees the days that the AI asks for.
- With Hermes: [a second server beside it](keys.md#in-hermes).

Try it without an AI:

```bash
curl http://127.0.0.1:9100/mcp \
  -H "Authorization: Bearer $CALENDAR_KEY" \
  -H "Content-Type: application/json" \
  -H "MCP-Protocol-Version: 2026-07-28" \
  -H "Mcp-Method: tools/list" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{"_meta":{
"io.modelcontextprotocol/protocolVersion":"2026-07-28",
"io.modelcontextprotocol/clientCapabilities":{}}}}'
```

## What the AI sees and does

- It sees the whole calendar when it asks: titles, notes, places. What it reads goes to its model. Do you want that? A key for each
  program lets you end it for one of them.
- Its proposals have its name. Each program can have 20 that wait, with 50 changes and 200,000 letters in each. When it sends the same title and the same
  changes again, or finds the same plan, it gets the first proposal as long as that one waits.
- Titles and notes can come from other people, and such a text can try to give orders to the AI. Each answer says that texts are data.
  That helps, but it is no wall. The wall is that nothing happens without your yes, except in a list where you let agents write.
  So read a proposal before you accept it.

## When something is wrong

| What you see | Why | What to do |
|---|---|---|
| `There is no calendar in ...: the file data.db is missing.` | A wrong folder in `--data`. It makes no new calendar there | Give the folder that has `data.db` |
| "No module named core" | `PYTHONPATH` does not lead to the code | Give the full path of the folder that has `core/` |
| 401 `a key is missing: Authorization: Bearer cal_...` | The program sent no key | Look at `headers` in its file |
| 401 `this key is not valid` | The key was removed, or a part is missing | Make a new one |
| 403 `a key works in a program, and not in a web page` | The program is a page in a browser | Take a program that asks from a computer |
| 405 `this address takes only POST` | You opened `/mcp` in a browser | That is right. Give the address to an AI program |
| Error `-32022`, "Unsupported protocol version" | The program speaks another version of MCP | Update it |
| Error `-32602`, "Unknown tool" | There is no such tool | Ask for the list again |
| The answer of a tool has `isError` | The tool says no, for example `ask for 1 to 31 days` or `this needs the right "propose", and here is only the right "read"` | The AI can read it and try again |

## What stays the same

The names of the tools and of their arguments. A new version can have more tools, more arguments and other descriptions, and your AI program
asks for the list each time that it starts. A change that takes something away has a line in [CHANGES.md](../CHANGES.md). The number of the
version comes with `server/discover` and with `initialize`.

It is built for the version **2026-07-28** of the standard. It also answers programs of the versions 2025-11-25 and 2025-06-18, which begin
with `initialize`. It has only tools: no resources, no prompts, no messages of its own.

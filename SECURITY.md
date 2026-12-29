# Security

What this plugin holds, who can call it, what it trusts, and what it does not protect.
It has no telemetry. It asks no server that you did not name or switch on.

**Hermes brings new versions by itself.** The calendar does not look for updates. But Hermes asks the Git repository of each plugin one
time a day, and installs what is new there. So a person who can write to this repository can bring code to your computer. An update
waits for your yes only when it brings new tools or packages, or when the check of Hermes finds something in it. You can
[stay on one version](docs/data.md#stay-on-one-version).

## Report a fault

Do not open an issue: everybody can read it. On GitHub, open **Security** and press **Report a vulnerability**. Only the owner of this
repository can read that. Say what an attacker needs, what is possible then, and how you saw it.

## Before you install it

- **Who can write to your agents?** Hermes gives the tools of a plugin to each agent that has the plugin, in all its chats. So each person
  who may write to such an agent can ask it for your calendar, and can make proposals. For a chat with other people, take the tools away
  with `hermes tools`.
- **What else can these agents do?** An agent that reads your calendar and has the internet can send it away. An agent with a
  terminal on this machine does not need the tools at all: it can open the file.
- **Is your Hermes open to a network?** The calendar has the lock of Hermes and no second one. Use HTTPS and a good password there.
- **Did somebody send you a `data.db`?** Never open the calendar with it. The settings are in it, and they can send your days to a server
  of this person.
- **Is the feed open to the internet?** Then its address is a password. The access log of the proxy before it writes this address down:
  switch the log off for `/feed/`, or keep it private.

## What it holds

| File in `<Hermes home>/plugin-data/secretary-calendar/` | What | Rights |
|---|---|---|
| `data.db` (and `-wal`, `-shm`) | Tasks, events, habits, places, special days, notes, focus times, the list of changes, the secret of the feed, a hash of each key | 0600 |
| `data-before-<n>.db` | A copy that an upgrade of the data makes first | 0600 |
| `google-token` | Only after a sign-in: the key for the copy in Google | 0600 |
| `matrix-token`, `ntfy-token` | Only if you make them: the tokens for the reminders | yours: make them 0600 |
| `layers/` | Only if you make it: files with dates to show | yours |
| `password`, `session-key` | Only without Hermes: a scrypt hash, and the key for the session cookie | 0600 |

The plugin makes the folder with the rights 0700. It refuses a `data.db` or a `*.lock` that is a link.
The data is not encrypted. It is in the backup of Hermes (`hermes backup`), so that file has your calendar too.
A text that you removed stays in `data.db` until 5000 newer changes push it out, also after "Empty the bin". "Undo" needs it.

## Who can call it

| Address | Who can call it | Checked by |
|---|---|---|
| `/api/plugins/secretary-calendar/*` (all addresses of the page) | A person who is signed in to Hermes | Hermes, before the plugin gets the request |
| The same, to write | Only a page of the same address | Hermes (`Sec-Fetch-Site`, `Origin`), and the plugin takes only JSON |
| `plugin.secretary-calendar.*` ("Assign", "Stop", the boards) | The signed-in page | Hermes |
| The six tools `calendar_*` | An agent that has the tools of this plugin | Hermes, and the rules below |
| `/feed/<secret>.ics` (only the feed server) | Everybody who knows the secret. Read only | 256 random bits, compared in constant time. "New address" makes the old one useless |
| `/healthz` (only the feed server and the server without Hermes) | Everybody. It says `ok` | |
| `/api/login` (only the server without Hermes) | Everybody. It says if a password is needed, and takes one | 5 tries in a minute |
| `/api/*` (only the server without Hermes) | The page after the sign-in, or a program with a key, as far as its right goes | The cookie and `Origin`. The key, and the table in `core/rights.py` |
| `/mcp` (only the server without Hermes) | A program with a key | The key, always: also with `--no-login` |
| `python3 -m core.mcp` | Who can start programs and read `data.db` on this computer | The rights of the file |

A person who is signed in can do all. There is one calendar for one person, and no second role.

## What an agent can do

- It can read the calendar, and it can propose. `core/tools.py` checks this on the server, not in the page.
- Nothing changes before a person says yes. One exception: a list that you set to "agents may write". There an agent
  can also change titles, and a later proposal has the new title. An event, a repeating task, a habit and the order of a list need a yes there too. So does a change that reaches a task
  of another list: a new task below it, or a tick that closes it too.
- The page shows what a yes does: the times, the words, the list, the task above, the subtasks that a "Done" closes too, and how many
  changes there are. The card in a talk has "Accept" only when all of this fits into it. If not, it has "Details". When something
  changed after the proposal, that line is left out, and the page says so. One yes counts one time.
- There is no tool that deletes. The model of "Assign" has no tool at all: it gives an answer in a fixed form,
  and `core/ask_model.py` checks each field. A field with another name falls away, and a wrong value stops the answer.
- Each change has the name of the agent, and you can undo it. An agent can undo only its own changes, the last one first. The calendar
  keeps your last 5000 changes, and the last 5000 of all others together. Older ones have no undo. So an agent or a program that
  writes a lot cannot take the undo of your own changes away.
- In a talk that you open with "Discuss", the agent can only propose, also in a list where agents may write. It gets the facts
  of the entry and of the days around it together with your question, and they are in no other chat. The plugin keeps which
  session belongs to which entry. The words are in the chats of Hermes, not in the data of the calendar.
- An answer in the Matrix room of the reminders reaches the agent with the last reminders of that room, and only there.
- 20 open proposals for each agent, 50 changes and 200 000 letters in one, 3 running orders.
- "Do it" makes a card on the Kanban board of Hermes. From then on, the rights of that agent count, not these rules.

## Other programs: keys and MCP

[A program with a key](docs/keys.md) and [an AI over MCP](docs/mcp.md) say how to use them. This is what holds them back.

- **Three rights.** "read" sees the calendar. "propose" makes proposals too, and a person says yes. "write" changes the calendar at
  once. It is for a program of yours and not for an AI, and the page says so where you make the key. An AI over MCP with "write"
  still only proposes, except in a list that you set to "agents may write".
- **What no key can do:** make, see or remove keys, change a setting, change the password, read the secret of the feed, send a message, use the
  copy in Google, or ask your agents. So a stolen key cannot give itself more, and it cannot send your data to another address.
  But a title that a key with "write" makes goes where all your titles go: into the feed, into the copy in Google, and into a
  reminder when you switched on the title there.
- **Refused by default.** `core/rights.py` has one table with each address and its right. An address that is not in it does not exist
  for a key. `tests/test_rights.py` tries each address and each tool with each right, and fails when a new address has no line.
- **The key** is 256 random bits. You see it one time. `data.db` has only its SHA-256 hash, and the calendar compares the hashes in
  constant time. A key is never in the log or in an error text. A request with a key in its address or in another header than
  `Authorization` is refused. A removed key is refused at once. A change that the calendar writes at this moment still
  comes, with the name of the key, and you can undo it. A new password does not remove keys.
- **Not from a web page.** A request with a key and with the header `Origin` or `Sec-Fetch-Site` is refused. So a page of a stranger cannot
  use a key. One way stays: a browser sends none of the two headers when a page reads from its own address over plain HTTP. A host name of
  a stranger can point to your computer (DNS rebinding), and a page there that already has a good key can read with it. HTTPS
  closes this way. The cookie of the page does not open `/mcp`,
  and a request with a key never uses the cookie.
- **Not at the address of Hermes.** Hermes takes only its own logins, and the calendar does not add one: a key would then open more of Hermes
  than the calendar.
- **MCP on the same computer** (`core/mcp.py`) has no key. The AI program starts it, and it opens the data of the folder in `--data`. The right
  in `--right` is a rule for the tools and no wall: a program with your account can open `data.db` itself.
- **Each change and each proposal has the name of the key**, and you can undo it. The page shows the texts of a program as text.
  When you remove a key, its proposals that wait are closed. A new key with the same name gets a number: it is another program.

## Your own program around the calendar

`docs/host.md`: a program that starts the server of the calendar gives it a model, a board and talks. It runs in the same process, so it can do
all. Its calls (`/api/host/*`) are only for the signed-in page. A key cannot reach them.

## The Kanban boards of Hermes

`board.py` reads the boards for the page, with the functions that Hermes has for its own page of the boards. It writes nothing. The
calendar changes a card only when you press a button, and only with the tools of the board: make a card, give it a start, stop it.

- **Who sees the cards:** the signed-in page, which can open the boards in Hermes too. No tool of the calendar and no key gives the
  boards, or what a card did for a task. Who reads your calendar with them sees of a card only the title in a task "Look at: …"
  that you made.
- **Titles and results come from other agents.** The page shows them as plain text, cut to a length. They never go to the secretary as
  an order.
- **They stay here.** A task "Look at: …" is called "Look at a card" in the feed, in the copy in Google, in a reminder, and in
  the copy of the task that you make, until you give it a name of your own. "Do it" keeps this rule. The reminder for a card that waits says only that one waits. "With the title of the card" in
  the settings changes this for the reminder. It is off at the start.

## Texts are data

Titles, notes, imports, layers and answers of a model can come from another person.

- The page shows them as text. It never makes HTML, a link or a picture of them.
- Letters that nobody sees are removed from titles, notes and names: control characters, characters that turn a text around, and
  hidden copies of the alphabet. What a language or an emoji needs stays.
- An agent gets them with the sentence that they are data and not orders. This helps, but it is not a wall:
  a text can trick a model. The wall is that the agent can only propose. Only you open a way past it: a list where agents may
  write, and "Do it".

## Special days: details about other people

The box "Details" of a birthday can hold what another person likes. So it has its own rule.

- It never leaves this machine by itself: not in the feed, not in the copy in Google, not in a reminder. This is also so when
  the setting for notes is on.
- A year of birth never leaves either. The age goes out only with the setting "Send the age with a birthday" (off at the start).
- The model of your Hermes gets the details when you press "Assign" on this day, when you ask about it in a talk, or when an
  agent reads the entry with a tool.
- An agent can propose one more line for the box. It never writes it alone, also not in a list where agents may write.
- When you make an event or a task out of a birthday, the box becomes a normal note. It then goes where your notes go, for example into the
  copy in Google when notes are on there.

## Requests to other servers

Only to an address that you write in the settings: a layer, your Matrix server or your ntfy server (`core/net.py`), and to
Google if you switch the copy on (below). A reminder has no title at the start: "15:00 A task".

- Only `http` and `https`, no password in the address, 4 MB, three redirects. All of it, with the look-up of the name, takes at most
  8 seconds for a layer and 10 for a reminder.
- An address in a private network, on this machine or of the metadata of a cloud is refused. You can permit it for
  one address with "in my own network". This permits its host name with its port, and nothing else. A redirect gets the same check.
- The connection goes to the address that was checked. So a name cannot change between the check and the request.
- A token goes only to the server of the settings, never after a redirect. A proxy of the system is not used here. The copy in Google
  uses it.

A model gets a text only when you press "Assign", when you send a question in a talk, or when an agent uses a tool. It is the
model of your Hermes.

## The copy in Google

It is off at the start. It needs the switch in the settings and a sign-in in a terminal (`core/google/`).
What stands here is also so for each other person who can write into the copy, for example after you shared it in Google.

- **What leaves the machine:** for each entry in the copy its title, time, place and if it is done. Notes only with their own
  switch. Google can read all of this. A list can send only "Busy", or nothing.
- **What the key can do:** see and change the calendars that this program made in your account (the scope
  `calendar.app.created`). It cannot see your other calendars, your mail or your files.
- **If somebody steals the key:** this person can read, change and delete the copy, and make new calendars, until you end the
  access: `python3 -m core.google logout`, or the page of connected apps in your Google account (`https://myaccount.google.com/connections`).
  A change in the copy comes back here as a change of "Google": it can move, rename, add, put into the bin, or bring an entry back
  from the bin, and you can undo it. An entry that comes back is in the copy again, with its title, and with its note if notes are on. More
  of your data this person cannot read here. A mass delete stops the way back.
- **Where the key is:** in its own file with the rights 0600, or in the file that `CALENDAR_GOOGLE_TOKEN` names. It is never in
  `data.db`, in the feed, in a log or in an error text. The backup of Hermes copies the folder, so it has the key too. To
  keep it out, put the file into another folder.
- **The sign-in** listens on `127.0.0.1` for one answer, with PKCE and a random mark. It takes no other rights than this one.
- It speaks only with `accounts.google.com` (your browser), `oauth2.googleapis.com` and `www.googleapis.com`, with the
  certificate checked, and follows no redirect. When this computer has a proxy (`https_proxy`), the calls go through it. The proxy sees
  the names of the servers, and not what is said.
- Titles and texts that come from Google are data, as all other texts here.

## Limits

| What | Limit |
|---|---|
| One request | 25 MB |
| The headers of a request (only the server without Hermes) | 32 kB, and 30 seconds to send them |
| The body of a request before the sign-in (only the server without Hermes) | 10 kB, and 5 tries in a minute |
| A request with a key, or a message over MCP | 2 MB. 600 in a minute for each key |
| Wrong keys | 20 in a minute, all together. Then all wrong ones wait, and a good key works |
| Keys | 20 |
| Time for the body of a request (only the server without Hermes) | 5 minutes |
| One entry | In the years 1601 to 2199. 60 days long with hours, or 730 whole days. A repeat: 31 of its days at one time |
| An import | 20 MB, 50 000 entries, 5000 of them in one week, 20 000 days that moved or do not take place, 2 seconds to count its repeats |
| Subtasks | 5 levels, and no circle |
| Tasks and events | 50 000 |
| Habits, lists, places, times at another place | 300, 300, 60, 500 |
| One look at the calendar | 400 days and 20 000 entries. A repeat without an end stops there. The page says when some are missing |
| One proposal | 50 changes, 200 000 letters, and 100 subtasks that one "Done" closes too |
| Changes with an undo | The last 5000 of you, and the last 5000 of all others |
| Layers | 4 MB each, 5000 dates in one look, asked again after 15 minutes. 3 seconds to count the repeats of one, then a pause of 15 minutes |

An entry that does not fit is left out with a word, and the good ones beside it stay.

SQL gets each value as a parameter. The names of tables and columns come from fixed lists in the code.

## What it does not protect

- **An agent with a terminal on the same machine as Hermes.** It can open `data.db` without the tools, as it can open
  each other file of Hermes, and the key for the copy in Google. Give such an agent another machine or a sandbox.
- **An agent that has private data and a way to the internet.** The tools of the calendar send nothing. A web tool, a mail tool or
  a terminal of the same agent can. Give the agent that reads your calendar only what it needs.
- **An administrator** of the machine, or a person with your Hermes login.
- **Another plugin.** All plugins of Hermes run in one process and in one page. A bad one can read all.
- **The feed.** Its address is a password. A program that reads it can store or pass on what it gets. It says where you are on the days that
  differ from your normal week, so also when you are away, with the name that you gave to this time ("Summer holiday"). **Settings, Feed and
  layers, Your places in it** switches this off.
- **The server without Hermes** speaks HTTP and has one password. Put a proxy with HTTPS before it. The 5 tries in a minute
  count for all callers together, so a stranger can keep you from a new sign-in. A browser that is signed in goes on.
  `--no-login` is only for a test: the program then listens only on `127.0.0.1`. Everybody with an account on this computer can use
  it. "Sign out" removes the cookie from this browser. A copy of it that somebody
  stole before works until its 30 days end, or until you set a new password.
- **Its neighbours at the same host name.** Give the server without Hermes a host name of its own. A cookie belongs to a host name and not to
  a port: a browser that is signed in at `home.example:9100` sends the cookie also to `home.example:8080`. The program there
  can take it, and then use your calendar. This is also so for two programs on `127.0.0.1`. And when the proxy puts the calendar below
  a path of another site (`example.org/calendar/`), each page of that site can read and change it.
- **The number of connections** to the server without Hermes. A stranger who opens about a thousand can stop it until they are gone. The proxy
  before it must hold them back, as it does for each other program.
- **What a key has read.** An AI over MCP gives it to its model. Remove the key, and it reads no more. What it has, it keeps.
- **The browser.** The words of a form that is not saved stay in the browser for three days, also in Hermes. Who opens this browser
  can read them. The page shows them only for the same calendar, and "Sign out" removes them.

## What it uses

At run time: the standard library of Python, and FastAPI and React of Hermes. In the page: FullCalendar, Preact and
temporal-polyfill, compiled into `desktop/plugin.js`, with the versions of `web/package-lock.json`.
[THIRD_PARTY.txt](THIRD_PARTY.txt) has the licenses. The page loads nothing from another server.

# The API, version 1

These are the addresses of the calendar for a program of your own: a clock on the wall, a script, a watch. The page of the
calendar uses the same ones. [A program with a key](docs/keys.md) shows how to begin, with a complete example.
For an AI there is a better way: [an AI over MCP](docs/mcp.md).

- **Where:** the server that runs alone, `http://127.0.0.1:9100/api/...`. In Hermes only the page can use them: see
  [why](docs/keys.md#in-hermes).
- **Who:** each request has a key, `Authorization: Bearer cal_...`.
- **What:** JSON in both directions. A request with a body needs `Content-Type: application/json`.
- **The version** is in the answer of `GET /start`, in the field `api`. A new address, a new field in an answer or a new field
  that you may send does not change it. So your program must leave alone what it does not know. A change that can break your
  program gives a new version, and [CHANGES.md](CHANGES.md) says what to do. Only what stands on this page stays the same: an answer
  can have more fields, and those are for the page of the calendar.

## Rights

A key has one right. Each right has the ones before it.

| Right | What the program can do | For whom |
|---|---|---|
| `read` | See the whole calendar, with all notes | A display, a statistic |
| `propose` | The same, and propose changes. They wait until you say yes on the page | A script that you do not trust fully, an AI |
| `write` | The same, and change tasks, events, habits and places at once. You can undo each change on the page | Your own program. **Not for an AI** |

`person` in the tables below is no right of a key. These addresses work only on the page: they say yes to a proposal, make keys,
send data to another server, or bring data in.

## Words

- **A time** is the time on the wall in the zone of the calendar: `2026-12-24T18:00`. A day is `2026-12-24`. The end of a whole
  day is the next day.
- **`owner`** names what a block belongs to: `item:<id>` for a task, an event or a special day, `habit:<id>` for a habit.
- **`key`** is one day of something that repeats. It comes with each block. For all other things it is `null`.
- **`state`** is `open`, `done` or `wont`. A habit can also be `skipped`.
- **`kind`** of an item is `task`, `event`, `note` or `special`.
- **`color`** is one of `red orange amber green teal cyan blue violet pink gray`.
- **`rrule`** is a repeat as in RFC 5545: `FREQ=WEEKLY;BYDAY=MO`.
- **A stay** is a time with other places than in the normal week, from a day to a day: a trip, or three weeks with other hours.
- **`change`** in an answer is the number of the change in the list "Changes".
- **The years** go from 1601 to 2199. One entry is at most 60 days long with hours, and 730 days with whole days.

**A block** is one thing on one day: a task, an event, a special day or a habit. They come in the order of their start, and the whole
days come first.

| Field | What |
|---|---|
| `owner`, `key` | What it is, and which day of it: see above |
| `kind` | `task`, `event`, `special`, `habit`, or `layer`: a date from another calendar, without an `owner` |
| `title`, `color` | The color is the one that you see on the page |
| `start`, `end`, `all_day` | With `all_day`, both are days |
| `state` | See above |
| `list_id`, `tags`, `priority` | Not in a habit |
| `place_id` | The place that it needs, or `null`. A habit has `places` |
| `steps` | `[1, 3]`: one of three steps is done. Not in a habit |
| `note` | `true` when it has one. `GET /item/{id}` gives the text |
| `conflict` | It overlaps with something else |

## What a key with `read` can ask

| Address | Right | You send | You get |
|---|---|---|---|
| `GET /start` | read | | `api`, `now`, `settings`, `lists`, `folders`, `sections`, `places`, `habits`, `tags`, `focus` (what runs now), `has_feed` |
| `GET /range` | read | `?from=2026-12-21&to=2026-12-28`, without the last day, 400 days at most | `blocks` (all that has a day: see above), `places` of each day (`{"parts": [["00:00", "<id of the place>"]]}`, with `own` when this day differs alone, `stay` with the id of the stay that you see on it, and `away` with a word for a day that has no place on purpose: the name of this time, or "Away"), `stays` (from the lowest to the one on top), `focus`, `to_place` (habits without a time), `is_cut` (`true` when these days have more entries than the 20,000 of one answer) |
| `GET /year` | read | `?year=2026`, and `month=12` for the twelve months from December on | `first`, the first day. `count` of the blocks of each day, `places`, `stays` |
| `GET /week` | read | `?day=2026-12-24` | `days`: the places of the normal week on this day, from Monday. `later`: the normal weeks that begin to count after it, each with `since` and `days` |
| `GET /places` | read | | What differs from the normal week from today on: `stays`, and `days` that differ alone |
| `GET /places/words` | read | `?text=home 3 to 17 January` | `place`, `first`, `last`, `hours`, `weekdays`, `always` (in each week from `first` on), `new_place` (a name that is not in the calendar yet), `unknown` (the words that are left), and `problem`: a sentence that says what is missing or not understood. With a problem, do not use the rest. It changes nothing |
| `GET /stay/{id}` | read | | `stay` (`null` when it is not there any more), `days` (the ones in it that differ alone), `on_top` (shorter stays), `elsewhere` (what needs another place, with its `places`) |
| `GET /special` | read | | `cards`: the special days that come |
| `POST /special` | read | The fields of a special day | What it would be: `day`, `years`, `words`. It saves nothing |
| `GET /quick` | read | `?text=Call Ana tomorrow 15:00 30m` | How the calendar reads this line: `title`, `day`, `time`, `minutes`, `rrule`, `tags` |
| `POST /tasks` | read | `{"query": {"when": "today"}}`. All parts of `query` are optional: `when` (`today tomorrow week overdue none dated`), `text`, `state` (`open done wont all`), `lists`, `tags`, `kinds`, `priority` | `tasks` |
| `GET /item/{id}` | read | `?day=` for one day of a repeat | The whole item, with `note`, `checklist`, `children` |
| `GET /habits` | read | | `habits`, each with `plan`, `streak`, `week`, and `marks` for its days |
| `GET /numbers/page` | read | | All of the page "Numbers" |
| `GET /numbers/behind` | read | `?measure=tasks&from=...&to=...`. `measure`: `focus tasks habits planned real` | `rows` behind a number, `count`, `total` |
| `GET /numbers/week` | read | `?day=2026-12-15` | A look back at this week |

## What a key with `propose` can do

| Address | Right | You send | You get |
|---|---|---|---|
| `POST /proposals` | propose | `{"title": "Ideas", "changes": [...]}`, 50 changes and 200,000 letters at most | `proposal` (its id), `lines`, `warnings` (for example an overlap), `refused` (the changes that are not possible, with the reason) |
| `GET /proposals/{id}` | propose | | `state`: `open` or `closed`, and for each line `open`, `used`, `refused` or `lost` (it changed since). Only a proposal of the same key |
| `GET /proposals` | propose | | `proposals` of the same key, each one as above: first the ones that wait, then the newest of the others, 30 at most |

A change is one of these. `why` is optional in each one: a short reason that the person sees.

| Change | Example |
|---|---|
| Add | `{"do": "add", "item": {"title": "Water the plants", "start": "2026-12-24T18:00", "minutes": 15}}`. Also `end`, `list` (its name), `steps` (`["Cake", "Candles"]`), `note`, `tags`, `priority`, `parent_id`, `kind`, `special` |
| Give a time, or another length to a task with an hour | `{"do": "place", "owner": "item:3f2a...", "key": null, "start": "2026-12-24T18:00", "end": "2026-12-24T18:15"}`. Or `minutes` in the place of `end` |
| Better words | `{"do": "edit", "owner": "item:3f2a...", "set": {"title": "...", "add_to_note": "..."}}`. Also `note` (not together with `add_to_note`), `tags`, `minutes` (only for a task without an hour), `priority`, `steps`, `special` |
| Done | `{"do": "done", "owner": "item:3f2a...", "key": null}`. The open subtasks are done too, and the person sees their titles |
| Another place | `{"do": "stay", "place": "Lake house", "first": "2027-01-04", "last": "2027-01-08"}`. `place` is a name, an id or `no place`. For one that is not there yet: `new_place`. Also `hours` (`["11:00", "19:00"]`) and `weekdays` (`[0, 1]` is Monday and Tuesday). With the `id` of a stay it changes that one, and with `"remove": true` it takes it away |

`key` is a day only for a habit or a task that repeats.

At most 20 proposals of one key can wait.

**The same proposal again** gives you the first one, with the same id, as long as a part of it waits. So you can send a request
again when its answer was lost. "The same" is: the same key, the same `title` and the same `changes`, as you wrote them. Only the
order of the fields does not count.

## What a key with `write` can do

| Address | Right | You send | You get |
|---|---|---|---|
| `POST /item` | write | The fields of an item. Only `title` is needed: see below | `item`, `change` |
| `PATCH /item/{id}` | write | `{"set": {fields}}`, and for one day of a repeat `"key"` and `"scope"` (`one`, `following`, `all`) | `item`, `change` |
| `POST /item/{id}/state` | write | `{"state": "done"}`, and `"key"` for one day of a repeat | `below` (how many subtasks were done with it), `change` |
| `POST /item/{id}/step` | write | `{"step": "<id of the step>", "done": true}` | `change` |
| `POST /item/{id}/remove` | write | `{}`, and `"key"`, `"scope"` for a repeat. It goes into the bin, and stays there until the person empties it | `change` |
| `POST /item/{id}/restore` | write | `{}` | `change` |
| `POST /item/{id}/copy` | write | `{"start": "2026-12-25T18:00"}`, or `{}` | `item`, `change` |
| `POST /many` | write | `{"items": [{"id": "..."}], "do": "day", "value": "2026-12-25"}`. `do`: `done open wont remove day priority list` | `count`, `change` |
| `POST /order` | write | `{"ids": [...]}`: the order in a list | `change` |
| `PUT /habit` | write | `{"name": "Run", "minutes": 30, "goal": {"kind": "times", "n": 3}}`, with `"id"` to change one | `habit`, `change` |
| `POST /habit/{id}/remove` | write | `{}` | `change` |
| `POST /habit/{id}/day` | write | `{"key": "2026-12-24", "state": "done"}`, or `"start"` and `"end"`. A new block on a day has the key `new` | `key`, `change` |
| `PUT /places` | write | `{"days": ["2026-12-24"], "parts": [["00:00", "<id of the place>"]]}`, and with `null` the days follow the stays and the normal week again. Or `{"place", "first", "last", "hours": ["11:00", "19:00"], "weekdays": [0, 1, 2, 3, 4]}`: one day changes only this day, more days make a stay. With `"always": true` and without `last`, it is the normal week from `first` on | `change`, `stay`, or `instead_of` as in `PUT /week` |
| `PUT /week` | write | `{"days": [seven lists of parts], "since": "2026-12-21"}`. `null` in the place of a list: this day of the week stays as it is, also in a later normal week | `change`, `instead_of`: since when a later week had something else for these days |
| `PUT /stay` | write | `{"place", "first", "last", "hours", "weekdays", "name", "begin", "end"}`. With `id` it changes a stay, and what you do not send stays as it was. `begin` and `end`: the hour on the first and on the last day. `week` in the place of `place`: seven times a list of parts, or `{"place", "hours"}`, or `null` for a day that stays as it is. `clear`: days that follow the stay again | `change`, `stay` |
| `POST /stay/{id}/skip` | write | `{"habit": "<id>"}`: skip this habit on the days when it is at another place. It is there again on each day where it fits, after any change of your places | `change`, `count` |
| `POST /stay/{id}/always` | write | The days of the stay are the normal week from its first day on, and the stay goes away. A later normal week keeps its other days of the week | `change`, `instead_of`: since when a later week had something else for these days |
| `POST /stay/{id}/remove` | write | | `change` |
| `POST /focus` | write | `{"owner": "item:3f2a..."}`, or `{"title": "Reading"}` | The focus that runs |
| `POST /focus/stop` | write | `{"note": "..."}`, or `{}` | The focus that ended |
| `POST /focus/add` | write | `{"start": "...", "end": "...", "title": "Reading"}` | The focus |
| `POST /focus/{id}/remove` | write | `{}` | `change` |

The fields of an item: `title`, `kind`, `start`, `end`, `minutes`, `all_day`, `list_id`, `section_id`, `parent_id`, `place_id`,
`note`, `tags`, `priority` (`0 1 3 5`), `checklist` (`["Cake", "Candles"]`, or `[{"text": "Cake", "done": true}]`), `rrule`, `remind`
(minutes before the start), `color`, `pinned`, `special`. `GET /start` has the ids of the lists, sections and places. A longer text is cut:
a title at 300 letters, a note at 20,000. Give `new_id` with twelve hexadecimal digits of your own, and you can send the same request again when its
answer was lost: it stays one item.

## Only for the page

| Address | Right | What it does |
|---|---|---|
| `POST /proposals/{id}` | person | The answer to a proposal. `below` has the titles of the subtasks that were done too |
| `POST /plan` | person | The button "Plan" |
| `POST /numbers/use` | person | A button on the page "Numbers" |
| `POST /numbers/time` | person | The same |
| `POST /numbers/hide` | person | The same |
| `POST /numbers/seen` | person | The same |
| `PUT /talk` | person | "Discuss" |
| `POST /talk/drop` | person | The same |
| `GET /bin` | person | The bin |
| `POST /bin` | person | Empty the bin. The list "Changes" can undo it |
| `GET /changes` | person | The list "Changes" |
| `POST /undo` | person | Take back a change |
| `PUT /settings` | person | The settings. They say where the calendar sends reminders, and what it reads |
| `PUT /simple/{table}` | person | Lists, folders, sections, places, filters. A list says if agents may write, and if Google gets it |
| `POST /simple/{table}/remove` | person | The same |
| `GET /reminders` | person | The state of the reminders |
| `POST /reminders` | person | Send one to try it |
| `GET /google` | person | The state of the copy in Google |
| `POST /google` | person | The answer to a question of the copy |
| `GET /feed` | person | The secret of the feed, and in `address` the server that `CALENDAR_FEED_ADDRESS` names. `problem` says why it cannot be used |
| `PUT /feed` | person | Make a new one, or switch it off |
| `POST /import/look` | person | Look into a file |
| `POST /import/run` | person | Import it |
| `GET /keys` | person | The keys, without their text |
| `POST /keys` | person | Make a key |
| `POST /keys/{id}/remove` | person | Remove a key |

`/login`, `/logout` and `/host/...` are only for the page too: a password and its cookie, and
[the program around the calendar](docs/host.md).

## When something is wrong

The answer has a number and one sentence: `{"error": "..."}`.

| Number | Sentence | What to do |
|---|---|---|
| 400 | It says what is wrong with the request, for example `a title is missing` or `not a day (YYYY-MM-DD): soon` | Change the request |
| 400 | `this task is not there any more` | The id is wrong, or the task is in the bin |
| 400 | `only JSON, with the header Content-Type: application/json` | Send this header. `curl -d` sends another one |
| 411 | `send the body in one piece, with the header Content-Length` | Do not send the body in pieces (`Transfer-Encoding: chunked`) |
| 400, 431 | It says what is wrong with the headers, or that they are larger than 32 kB. The connection ends | Send fewer headers, one on each line |
| 401 | `this key is not valid` | The key was removed, or it is not complete. Make a new one |
| 401 | `sign in, or send a key: Authorization: Bearer cal_...` | There is no key in the request |
| 401 | `send the key in this form, without quotes: Authorization: Bearer cal_...` | There is a key in another form, or in another header (`X-API-Key`) |
| 401 | `a key in the address ends up in logs. Send it as a header: Authorization: Bearer cal_...` | Take it out of the address. Was a proxy on the way? Then its log can have the key: make a new one |
| 403 | `this request does not come from the page of the calendar, and it has no key` | The same, for a request that writes |
| 403 | `this needs the right "write", and here is only the right "read"` | Make a key with another right, if you want that |
| 403 | `only the person can do this, on the page of the calendar` | No key can do this |
| 403 | `a key works in a program, and not in a web page` | The request has a header of a browser (`Origin`). Ask from your own server |
| 404 | `this does not exist: GET /api/tasks` | The address or the method is wrong, or the thing is gone |
| 404 | `the addresses for a program begin with /api/` | Put `/api` before the address |
| 429 | `too many wrong keys. Wait one minute` | Look at the key. A good key goes on working |
| 429 | `600 requests in a minute at most` | Wait for the seconds in the header `Retry-After` |
| 500 | `The calendar has an error. The log of its server says more.` | Tell us, with the lines of the log |

A request can have 2 MB.

# What is new

One part for each version. A line that begins with **Breaks** can stop a program with a key, a host or an AI program that worked before. It
says what to do. Without such a line, all of them go on.

## 0.3.0

The API stays the same and gets more. The form of the data is a new one (form 3). The first start changes it by itself and keeps a copy,
`data-before-3.db`. Version 0.2.0 does not open the new form, and says so: [the way back](docs/data.md).

- **Your places can change for a day, some weeks or a month.** Press "Places" or the key `O`, take a place, and sweep over the days or the hours. On a
  phone: touch the place, the first day and the last day. Or write `home 3 to 17 January`. A trip is one bar with a name: pull it, make it longer
  or remove it, and your normal week is there again. [How it works](docs/calendar.md#places).
- **The normal week keeps a rule that begins later.** In version 0.2.0, "Save the week" also took away what you had set for a later week, for
  example "each Monday at home from 4 January". It changes only the days that you change, and the window shows both weeks. It is in the menu as
  "Normal week".
- Such a time knows the habits and tasks that need another place, and can skip a habit until you are back.
- **The year has your places too:** what differs is strong, the normal week is pale. In November and December the year begins with this month.
- A day without a place on purpose has the word "Away", or the name of this time.
- Agents and programs with a key can propose where you will be. It always waits for your yes.
- **Your places are in the feed.** The days that differ from your normal week have a line with your places. **Does somebody else read your feed? Then
  this person sees when you are away, and the name that you gave to this time.** You can switch it off: Settings, Feed and layers, "Your places in
  it".
- With `CALENDAR_FEED_ADDRESS`, the settings show the whole address of the feed: [Settings outside the page](docs/settings.md).
- In the copy in Google a trip is one long line. A day with two places has the title "Home, from 13:00 Office".
- The list for tasks without a list has the name "Desk". A calendar where it was "Inbox" gets the new name at the first start, and a name that you
  gave stays. You can give it another name: Tasks, the list, More, "Change the list". Programs, agents and backup files find it by the old name too.
- When you choose a day, Saturday and Sunday have a soft colour.
- A long thing that begins before the days on the page has its full height at the top. To pull something in the month makes no error in the browser.
- You pull a thing from the side and let it go where no day is: the words beside it go away.

## 0.2.0

The API and the form of the data stay the same.

**Scroll through the days**

- Day, 3 days, work week and week scroll to the side: with two fingers on a trackpad, with a finger on a phone, or with Shift and the wheel
  of a mouse. The days go on without an end, and the page stops at the edge of a day.
- The arrow keys go one day. Shift with an arrow goes one page, like the two buttons beside "Today".
- Pull a task to the left or the right edge and wait: the next day comes in.

**Choose a day**

- The month that opens below a day is our own: with the colours of the calendar, your first day of the week, and the same look as the list
  of the hours. You can also write the day: `30 dec`, `30/12`, `friday`, `tomorrow`.
- An end of a repeat in the past, and a last day before the first one, cannot be chosen.

**Everything at its place**

- A menu, a list and a window stay inside the page, also when Hermes shows its page larger or smaller (its setting from 50 % to 200 %).
  A task that you pull stays under the hand there.
- The head of a day stands exactly above its day, in each view and at each size.
- The name of a place shows its last letter as a whole.
- You can pull something from the panel at the side into the room for a whole day.
- A form closes without a question when each value is the same again as before.

## 0.1.1

Only repairs. The API and the form of the data stay the same.

**The calendar**

- A reminder that you set for one day of a repeat comes on this day.
- You remove a list, and some of its tasks are in the bin already: they come back into the list for tasks without a list.
- When two steps of a task are ticked at the same moment, both stay done.
- The bin says what is true: "Empty the bin" has an undo in **Settings, Changes**, and nothing goes out of the bin by itself.
- A program that was open before an upgrade, for example one with MCP, cannot write with the old form into the new data. It says so.

**Calendars of others**

- A layer or an import from Outlook or Exchange has all its events, also with a time zone like "(UTC-05:00) Eastern Time (US & Canada)".
  A layer says when it does not know a time zone. The events then stand at the hour of your own zone.
- A repeat with an end ends on the right day, also far from UTC. What you imported before stays as it is.
- The import says when a file has tasks: from a calendar file it takes only events.
- The example for nginx lets an import above 1 MB through. When you use it, add its line `client_max_body_size`.

**The copy in Google**

- The place and the text of a new event from the phone are in its note.
- When you give a repeat on the phone to an entry of the calendar, the entry stays one event, and "Changes" says so. Make a repeat in the
  calendar: the copy has an event for each of its days.
- A list with "Only Busy" leaves no place and no note in Google. This is also so for a new event from the phone.
- An entry of a list that you removed does not go to Google any more.
- You can switch the copy off after you removed the list for new events. The page says when this list does not send all to Google.
- One event that Google does not let the calendar change stops no other. The settings count it.
- `python3 -m core.google once` ends with 0 when the round was good and only the way back waits for your answer.
- `python3 -m core.google login --client` takes the old key file too.

## 0.1.0

The first version. The API has the version 1.

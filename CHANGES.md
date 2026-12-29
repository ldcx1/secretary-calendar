# What is new

One part for each version. A line that begins with **Breaks** can stop a program with a key, a host or an AI program that worked before. It
says what to do. Without such a line, all of them go on.

## 0.1.1

Only repairs. The API and the form of the data stay the same.

**The calendar**

- A reminder that you set for one day of a repeat comes on this day.
- You remove a list, and some of its tasks are in the bin already: they come back into the inbox.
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

# Settings outside the page

All are optional. They are environment variables of Hermes.

| Variable | What |
|---|---|
| `CALENDAR_ZONE` | The time zone, for example `Europe/Paris`. With it, the first start does not ask the browser |
| `CALENDAR_DATA` | Another folder for the data |
| `CALENDAR_SECRETARY` | The agent that is the secretary, until you choose one in the settings. Without it: the default agent of Hermes |
| `CALENDAR_LAYERS` | A file or a folder with more dates to show (see below) |
| `CALENDAR_MATRIX_TOKEN` | A file with the token of the Matrix account that sends the reminders. Without it: `matrix-token` beside the data |
| `CALENDAR_NTFY_TOKEN` | The same for your ntfy server. Without it: `ntfy-token` beside the data |
| `CALENDAR_REMINDERS` | `off`: another program sends the reminders |
| `CALENDAR_GOOGLE_TOKEN` | The file with the key for the copy in Google. Without it: `google-token` beside the data |
| `CALENDAR_FEED_ADDRESS` | Where the feed server answers, for example `https://calendar.example.org`. The settings then show the whole address of the feed |

**Reminders** come in the page when it is open. For your phone there are two ways, in **Settings, Reminders**. This program
sends them, not the model. So they come on time when the model is off or slow.

- **A Matrix room:** the address of the server and the room. The token is the one of an account that is in the room and can
  write there. If this is the account of an agent of Hermes, your answer in the room goes to this agent. It knows the last
  reminders, and it can propose a change. You say yes or no in the calendar.
- **An ntfy server:** its address and a topic. Take a topic only for the calendar.
- **With both,** ntfy gets a reminder only when Matrix does not take it, also not at the second try. The settings page shows
  what works. "Send a test" sends one message each way.

**Layers** are dates that you see and cannot change: the address of a calendar (`.ics`), or a file in the folder
`layers` beside the data. A list of dates is JSON:

```json
{"name": "Holidays", "color": "teal", "dates": [{"date": "2027-01-06", "title": "Epiphany"}]}
```

**The feed for other calendars.** All addresses of Hermes need a login, and a calendar program cannot do this. So a small
server gives only the feed. Start it on the same machine, on the same data:

```bash
cd ~/.hermes/plugins/secretary-calendar
python3 -m core.serve --feed-only \
  --data ~/.hermes/plugin-data/secretary-calendar --port 9100
```

It answers only to `/feed/<secret>.ics` and sends the reminders. Put your proxy with HTTPS before it, and set
`CALENDAR_REMINDERS=off` for Hermes. The secret is in the settings, below "Feed and layers". Hermes does not know the name of your proxy. When
you set `CALENDAR_FEED_ADDRESS=https://calendar.example.org` for it, the settings show the whole address, ready to copy. Without it you put
your name and the `/feed/<secret>.ics` of the settings together. Give only `http` or `https` and the name, and no password.

**Your places in the feed.** A trip is one long line with its name at the top of its days, or "Away" when it has no name and no place. A day that differs from your normal week has its places
there, for example "Office, from 14:00 Home". These lines do not make you busy. The other days have none, so your phone stays quiet. **Settings,
Feed and layers, Your places in it** changes this to each day, or to no places. Everybody who reads the feed then knows where you are.

**Other programs** come in with a key, but not at the address of Hermes: [A program with a key](keys.md#in-hermes).

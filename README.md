<img src="web/public/icon.svg" alt="" width="88" />

# Secretary Calendar

**You were going to write a novel. Then Tuesday happened.**

Secretary finds you the hour, holds your place, and never moves a thing without asking. It is an open source calendar and task
app: a plugin for [Hermes Agent](https://hermes-agent.nousresearch.com), and it also runs alone.

<!-- links of website/links.js -->
[**Try it in your browser**](https://ldcx1.github.io/secretary-calendar/demo/) · [Website](https://ldcx1.github.io/secretary-calendar/)
<!-- end -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/pictures/preview-dark.png" />
  <img src="website/pictures/preview-light.png" alt="A week. Each day has the colour of its place, and habits, tasks and meetings are blocks." />
</picture>

- **Monday is blue, Saturday is green.** Home, office, a client: each place has a soft colour behind your tasks, so one glance
  says what kind of day it is.
- **Half past seven belongs to the novel.** A habit is a block with an hour and a length, as a meeting is. Shrink it, move it or
  skip it, just on that day.
- **Free hours stop hiding.** Press "Plan", and habits and tasks each get a real time. Plain rules, no model.
- **Agents write in pencil.** An agent can make a task clear, sort a list or move a day. You say yes or no to each line, and each
  change has an undo.
- **Secrets stay secret.** Your data is one file on your own computer. Nothing leaves it until you switch something
  on or ask an agent.

There is more: special days, numbers, a focus timer, reminders, a phone view, an import, a copy in Google.
[What it does](docs/calendar.md) has all of it, and says what each small sign means.

## Install

### In Hermes

You need Hermes 1.0.8 or newer: `hermes --version` says it. On an older one the plugin does not start, and says why.

```bash
hermes plugins install https://github.com/ldcx1/secretary-calendar --enable
```

1. Start Hermes again.
2. Open Hermes in the browser, for example with `hermes webapp`. Go to **Hermes Market**, **Plugins**, and switch on
   **Secretary Calendar**. Each browser wants this one time, also the one on your phone.
3. Open **Calendar** at the side.

The first start takes the time zone, the clock (12 or 24 hours) and the first day of the week from your browser. You can
change them in the settings.

**What it does on your computer:**

- It asks no other server until you write its address into the settings (a calendar with more dates, Matrix, ntfy), or sign in at Google. The
  keys for these stand in files beside your data.
- Each agent that has the plugin can read the calendar, so the model of your Hermes sees what it reads. Other people write to your agents
  too? [Read this first](SECURITY.md#before-you-install-it).
- It reads the Kanban boards of Hermes and shows them. In the background it sends your reminders, and keeps the copy in Google.
- It has no telemetry. New versions come by themselves: Hermes looks for them one time a day, and installs them. You want to choose the day?
  Switch this off with `hermes plugins auto-update off`, or [stay on one version](docs/data.md#stay-on-one-version).

**The desktop app of Hermes:** the page is made for it too (it is the same plugin format), but nobody has tested it there.

### Without Hermes

The same calendar runs as a small web app. It needs Python 3.11, and Docker one time to build the page:

```bash
git clone https://github.com/ldcx1/secretary-calendar calendar
cd calendar
bash web/build.sh
python3 -m core.serve --data data --sample --no-login
```

Open `http://127.0.0.1:9100`: you see an invented example. [Without Hermes](docs/without-hermes.md) says how to use it for your own
days, with a password. "Assign" and "Discuss" need a program with a model around the calendar. Hermes is one, and
[you can write your own](docs/host.md).

## Read more

| You want | Read |
|---|---|
| All that it does, and the signs | [What it does](docs/calendar.md) |
| Chats, boards, "Assign" and "Discuss" | [Use it with an agent](docs/agents.md) |
| Reminders, layers, the feed for other calendars | [Settings outside the page](docs/settings.md) |
| Your days on the phone when this computer is off | [A copy in Google](docs/google.md) |
| An AI on your desktop that reads your week and proposes | [An AI over MCP](docs/mcp.md) |
| A script or a device that uses the calendar | [A program with a key](docs/keys.md) |
| All addresses for programs, with the rights and the errors | [API](API.md) |
| "Assign" and "Discuss" with your own agents, without Hermes | [Your own program around the calendar](docs/host.md) |
| Backup, upgrade, remove | [Your data](docs/data.md) |
| What is new, and what can break your program | [Changes](CHANGES.md) |
| Who can call what, and what is not protected | [Security](SECURITY.md) |
| Change the code, run the tests, what it costs | [Work on it](docs/development.md) |
| The website with the demo | [The website](docs/website.md) |

## Support

Something is wrong, or you miss something? [Report an error, propose a change](CONTRIBUTING.md) says how. A fault in the security goes
[another way](SECURITY.md#report-a-fault).

<!-- coffee of website/links.js -->
The calendar is free. Coffee isn’t: if it finds you a free hour, you can [buy me one](https://buymeacoffee.com/ldcx1).
<!-- end -->

## License

MIT, see [LICENSE](LICENSE). [THIRD_PARTY.txt](THIRD_PARTY.txt) has the licenses of the software inside the page.

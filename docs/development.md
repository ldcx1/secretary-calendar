# Work on it

[Report an error, propose a change](../CONTRIBUTING.md) has the rules. This page says where things are, how the tests run, and what the
calendar may cost.

| Folder | What |
|---|---|
| `core/` | The calendar: data, repeats, planner, import, feed, tools. Python 3.11, standard library only. It knows nothing of Hermes. Begin with `calendar.py` and `api.py` |
| `core/host.py`, `core/host_calls.py` | What the program around the calendar gives, and the calls of the page that need it: [Your own program](host.md) |
| `core/rights.py`, `core/keys.py`, `core/serve_programs.py`, `core/mcp.py` | The way in for other programs. A new address of `api.py` needs a line in `rights.py` and in [API.md](../API.md): a test says so |
| `core/numbers/`, `core/google/` | The page "Numbers", and the copy in Google |
| `__init__.py`, `host.py`, `board.py`, `dashboard/` | The half in Hermes: tools, "Assign", the Kanban boards, the addresses of the page |
| `web/src/` | The source of the page, with a folder for each part. It begins in `plugin.jsx` inside Hermes and in `alone.jsx` without it. `bash web/build.sh` makes `desktop/plugin.js` |
| `examples/` | A small program around the calendar, to copy |
| `website/` | The website with the demo: [its own page](website.md) |
| `tests/`, `.github/` | The tests, and the jobs that run them for each push |
| `package.sh` | Copies only what Hermes needs, for example for an image |

Most files begin with one or two sentences about their subject. `./check-style.sh` checks the form of the code, and
`./check-style.sh --fix` repairs it. It also finds names that do not exist. Its first lines say what it needs.

## Tests

```bash
tests/run.sh                      # all tests. It needs Docker and Git, and the tests have no way to the internet
tests/run.sh browser undo         # one file of the page. The rest of the line goes to Playwright
tests/run.sh pictures             # a picture of each view and each form, in tests/report/pictures
```

| Where | What |
|---|---|
| `tests/*.py` | The core and the half in Hermes, with `unittest` |
| `tests/contract.py` | What each program around the calendar must do. It runs for no program, the example, the example in `docs/host.md` and Hermes |
| `tests/test_documents.py` | The examples of the documents for programs run as they stand there |
| `tests/browser/` | The page, with [Playwright](https://playwright.dev): one file for each subject. They run on a laptop in Chromium. The ones with the tag `@phone` run on a phone in Chromium and in WebKit instead, and the ones with `@everywhere` on all three |
| `tests/hermes/` | The page in a real Hermes, with a stand-in for the model |
| `tests/website/`, `tests/website-pictures/` | The website and its demo, and its pictures |
| `tests/pictures/` | No tests: the pictures |
| `tests/all.sh` | The same without Docker. Its first lines name the programs that it needs |

- **Each test of the page** has its own server, data and clock. It fails on an error or a warning in the console, and on a request
  to another address. A test that wants an error says so with `problems.expect(...)`.
- **A test that is red** leaves a report for the browser, at `http://127.0.0.1:9190` after this command. The one of the website is in
  `tests/report/website/html`.

  ```bash
  python3 -m http.server --bind 127.0.0.1 --directory tests/report/html 9190
  ```

- **Another version of a package:** change `package.json`. `web/build.sh --update` makes the lock file of the page, and `tests/run.sh`
  builds its image again.

  Dependabot does this one time a month, with pull requests for `next`. The one for `web/` needs a hand: take its branch, run
  `bash web/build.sh`, and commit `desktop/plugin.js` and `THIRD_PARTY.txt`. Dependabot does not see the image of Node in
  `web/container.sh`.

  `fullcalendar` stays at its exact version: `web/src/grid/interaction.js` changes parts of it that are not public. After another version
  look at that file, and run `tests/run.sh browser moving odd-pulls side-scroll day-heads zoom`.

**A new version** has a part in [CHANGES.md](../CHANGES.md). A change of [API.md](../API.md), of [the host](host.md) or of
[a tool](mcp.md) that can stop a program of another person gets a line there that begins with **Breaks**.

The page in a real Hermes, before a new version (about 15 minutes, 3 GB of memory):

```bash
export HERMES_IMAGE=<image of Hermes>
tests/hermes/run.sh check
```

The first lines of `tests/hermes/run.sh` say how to start such a Hermes and look at it. To see the page with a false board and without
Hermes:

```bash
python3 -m tests.board --data /tmp/try --port 9101 --sample
```

## A new version

**A push to `main` is on the computers of the users within a day.** `hermes plugins install` takes the default branch of the repository, and
Hermes looks there one time a day. It cannot follow a tag or another branch. So there are two branches:

| Branch | What |
|---|---|
| `next` | The work. Each pull request goes here |
| `main` | Only versions. It is the default branch, and it always keeps this name |

1. In `next`: write the part of the version in `CHANGES.md`, and its number in `plugin.yaml`, `core/__init__.py` and
   `web/package.json`. A test compares them.
2. Run `tests/run.sh`, and the tests in a real Hermes.
3. `git push origin next`, and wait until the job **tests** is green on GitHub.
4. Put the same commit on `main`, with its name:

   ```bash
   V=v0.3.0
   git tag $V next
   git push origin next:main $V
   ```

A mistake in a version gets a new version. Never push `main` back to an older commit: Hermes goes only forward, and each user would stay on the
version with the mistake.

**The rules of the repository on GitHub** hold this, also when you are in a hurry:

1. **Settings, Rules, Rulesets, New branch ruleset**, for the default branch: *Restrict deletions*, *Block force pushes*, and *Require status
   checks to pass* with the job **tests**. Leave the list of people who can go around it empty.
2. The same for tags with the name `v*`: *Restrict updates* and *Restrict deletions*.
3. **Your account** needs a passkey or a second factor. Who has your account can write to all users.
4. **Settings, Actions, General**: the token of the jobs can only read, and each run for a person from outside waits for your approval.
5. **Settings, Advanced Security**: *Private vulnerability reporting*, *Dependabot alerts*, *Secret Protection* with *Push protection*, and
   *CodeQL analysis* with the default setup. *Dependabot security updates* stay off: their pull requests go to `main`, and that is a
   version for all users. After an alert, repair it in `next` and make a version.

## What it needs

Measured on a laptop. "Three years" is a full calendar: 9,700 tasks and events, 41 lists, 8 habits with a mark for each day.

| | The sample | Three years | Limit of the tests |
|---|---|---|---|
| Memory that the plugin adds to Hermes, after 1,000 requests | 7 MB | 25 to 40 MB | 40 MB |
| The same, when five pages ask at one time | | 40 to 55 MB | |
| Memory of the server without Hermes, after 1,000 requests | 30 MB | 49 MB | 60 MB |
| The same, when 20 pages ask at one time | 33 MB | 59 MB | 80 MB |
| Memory of the feed with the reminders, six devices at one time | 33 MB | 51 MB | 80 MB |
| Memory of the copy in Google | 26 MB | 46 MB | |
| Processor when nobody looks | 0.03 % of a core | 0.1 %, and 0.3 % with the copy in Google | |
| A week, six weeks, a year | 3, 6, 17 ms | 25, 46, 194 ms | ten times 30, 60, 250 ms |
| Memory of the page after 100 changes of the view | 9 MB | 12 MB | 40 MB |
| The first visit on the line | 330 kB | 360 kB | 400 kB |
| `data.db` | 1.2 MB | 16 MB | |

- **An open page** asks one small question each minute. It loads its days again when something changed, and after 5 minutes. With a
  board of agents it asks for the cards too: each minute, and each 15 seconds while an agent works on one of your tasks. A page that
  nobody sees asks nothing.
- **The list of changes** keeps the last 5,000 changes of the person, and the last 5,000 of all agents and programs together. That is about half a
  year for a busy person, and 7 MB for each of the two. "Undo" goes back so far.
- **An import** of 5,000 events takes 2 seconds and 80 MB. The largest file that it takes (20 MB) needs 400 MB for some seconds.
- **A layer** stays in memory with its text. 5,000 events in it add 150 ms to each view.

`tests/test_budget.py` and `tests/browser/budget.spec.js` fail when a change breaks a limit. `python3 -m tests.years <folder>` makes the data
of three years.

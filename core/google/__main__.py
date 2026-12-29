"""The copy in Google, in the terminal.

  python3 -m core.google login --client FILE [--data DIR] [--token FILE] [--no-browser]
                                             sign in: it opens your browser
  python3 -m core.google once                one round. The answer is 1 when it did not work
  python3 -m core.google run                 a round each minute (core.serve --google does the same)
  python3 -m core.google status              the last round, and what waits for you
  python3 -m core.google logout              end the access at Google, and remove the key from this machine

The key lets this program see and change only the calendars that it made itself (the scope calendar.app.created).
It is in a file of its own: `google-token` beside data.db, or the file that CALENDAR_GOOGLE_TOKEN names. It is never in
data.db."""

import argparse
import json
import os
import pathlib
import threading

from ..calendar import Calendar
from . import loop, once, state
from .door import Problem, key_path
from .login import sign_in, sign_out


def main():
    commands = {"login": _login, "logout": _logout, "once": _once, "run": _run, "status": _status}
    args = _arguments(tuple(commands))
    if args.token:
        os.environ["CALENDAR_GOOGLE_TOKEN"] = args.token
    try:
        commands[args.what](args)
    except Problem as problem:
        raise SystemExit(f"{problem}.") from None


def _arguments(commands):
    parser = argparse.ArgumentParser(prog="core.google", description="The copy in a Google calendar")
    parser.add_argument("what", choices=commands)
    parser.add_argument("--data", default=os.environ.get("CALENDAR_DATA", "data"), help="the folder with data.db")
    parser.add_argument("--client", help="the file of the OAuth client from the Google Cloud console, or an older key")
    parser.add_argument("--token", help="the file for the key, when it is not beside data.db")
    parser.add_argument("--no-browser", action="store_true", help="only write the address of the page")
    return parser.parse_args()


def _login(args):
    if not args.client:
        raise Problem("Say where the file of the OAuth client is: --client FILE. docs/google.md says how you get it")
    path = key_path(args.data)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    print(f"Signed in. The key is in {sign_in(args.client, path, not args.no_browser)}")


def _logout(args):
    if sign_out(key_path(args.data)):
        print("The access has ended, and the key is removed.")
    else:
        print("The key is removed. Google did not confirm the end: look at myaccount.google.com/connections")


def _once(args):
    cal = _open_calendar(args)
    print("Done." if once(cal) else "The copy is off in the settings.")
    paused = state(cal)["paused"]
    if paused:  # the round itself was good, so this is no error for a timer
        print(f"The way back waits for your answer in the settings ({paused['why']}).")


def _run(args):
    path = _open_calendar(args).store.path
    print("A round each minute.", flush=True)
    loop(threading.Event(), lambda: Calendar(path))


def _status(args):
    print(json.dumps(state(_open_calendar(args)), ensure_ascii=False, indent=1))


def _open_calendar(args):
    path = pathlib.Path(args.data) / "data.db"
    if not path.exists():
        raise Problem(f"There is no calendar in {path.parent}")
    return Calendar(path)


if __name__ == "__main__":
    main()

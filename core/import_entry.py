"""One entry of a file that is imported: the dict that both readers give (import_csv.py, import_ics.py).

It has the fields of an item, and also:
  list, folder, column   the names of its list, its folder and its section
  order                  its place among the others
  name, parent           its number in the file, and the number of the task above it
  created                when it was made, as the file says it
  gone                   the days of a repeat that do not take place
  moved                  [(day, start, end, title)] of the days that are at another time"""

from .clock import Wrong
from .lists import MOST

NO_TITLE = "(no title)"
MOST_CHANGED_DAYS = 20_000


def check_size(entries, changed_days=0):
    """Stop while the file is read: a small file can name millions of days or rows, and they would take all memory."""
    if entries > MOST["item"]:
        raise Wrong(f"the file has more than {MOST['item']} entries")
    if changed_days > MOST_CHANGED_DAYS:
        raise Wrong(f"the repeats of the file have more than {MOST_CHANGED_DAYS} days that moved or do not take place")


def special_day(cal, title, kind, day, problems):
    """The fields of a special day. Only for a kind that the file names: a word in a title is no reason.

    The year stays open, because a file does not say what its year means."""
    if kind in ("birthday", "anniversary"):
        problems.append(f"{title}: the file has no clear year. Open the entry and write it, if you know it")
    return {"kind": "special", **cal.special_fields({"special": {"type": kind}, "start": day}, {})}

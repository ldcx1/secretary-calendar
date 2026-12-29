"""What a value in the calendar may be: each check gives the clean value, or stops with Wrong."""

import re

from .clock import Wrong, minutes_of
from .store import new_id

COLORS = ("red", "orange", "amber", "green", "teal", "cyan", "blue", "violet", "pink", "gray")
PARTS = {"any": (0, 1440), "morning": (0, 720), "afternoon": (720, 1080), "evening": (1080, 1440)}
# The last group is half of an emoji: a text that was cut can end with one, and UTF-8 cannot write it.
CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f\ud800-\udfff]")
FLAG = "\U0001f3f4[\U000e0030-\U000e0039\U000e0061-\U000e007a]{3,6}\U000e007f"  # Wales: a black flag, and letters
UNSEEN = re.compile(
    f"({FLAG})|"
    "[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0"
    "\ufff0-\ufffb\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e00ff\U000e01f0-\U000e0fff]"
)
EMPTY_BRAILLE = "\u2800"
# These change the letter before them: another form of it, then U+200C or U+200D. Emoji, Persian, Hindi, Mongolian and
# the names of Japan need them. More of them, or some without a letter, are a hidden text.
FORMS = "\u180b-\u180f\ufe00-\ufe0f\U000e0100-\U000e01ef"
JOINERS = "\u200c\u200d"
AFTER_A_LETTER = re.compile(
    f"([^\\s{FORMS}{JOINERS}][{FORMS}]?+[{JOINERS}]?+)[{FORMS}{JOINERS}]+|(?<!\\S)[{FORMS}{JOINERS}]+"
)
NEW_LINE = re.compile("\r\n|[\r\x85\u2028\u2029]")
ROW_ID = re.compile(r"[0-9a-f]{12}")
MOST_LETTERS_OF_A_NOTE = 20_000
MOST_TAGS = 30
MOST_STEPS = 200


def _seen(text):
    """Without what nobody sees: a model would read it, and it can turn the text around."""
    if text.isascii():
        return text
    text = UNSEEN.sub(lambda found: found[1] or "", text.replace(EMPTY_BRAILLE, " "))
    return AFTER_A_LETTER.sub(lambda found: found[1] or "", text)


def line(text, most=300):
    """One line of text that a person can see."""
    return " ".join(_seen(CONTROL.sub(" ", str(text or ""))).split())[:most]


def body(text, most=MOST_LETTERS_OF_A_NOTE):
    text = NEW_LINE.sub("\n", str(text or ""))
    return _seen(CONTROL.sub("", text))[:most].strip("\n")


def note_with(note, added):
    """The note of an entry with one more line. A line that does not fit is not lost in silence."""
    text = f"{note or ''}\n{added}".strip()
    if len(text) > MOST_LETTERS_OF_A_NOTE:
        raise Wrong("the note is full")
    return text


def number(value, low, high, name):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
        raise Wrong(f"{name} must be a number from {low} to {high}")
    return int(value)


def one_of(value, choice, name):
    if value not in choice:
        raise Wrong(f"{name} must be one of: {', '.join(map(str, choice))}")
    return value


def hours(value):
    """["11:00", "19:00"], or None for all day."""
    if not value:
        return None
    if not isinstance(value, list) or len(value) != 2:
        raise Wrong('hours must be two times, for example ["11:00", "19:00"]')
    begin, end = value
    if minutes_of(begin) >= minutes_of(end):
        raise Wrong("the last hour is before the first one")
    return [begin, end]


def weekdays(value):
    if not isinstance(value, list):
        raise Wrong("the days of the week must be a list, for example [0, 1] for Monday and Tuesday")
    found = sorted({number(day, 0, 6, "a day of the week") for day in value})
    if not found:
        raise Wrong("choose at least one day")
    return found


def id_of_new(data):
    """The page names a new row itself, with `new_id`. So a row that it sends again, because the answer was lost, is
    still one row."""
    key = data.get("new_id") or new_id()
    if not ROW_ID.fullmatch(str(key)):
        raise Wrong("this is no id")
    return key


def _tag(text):
    return line(text, 40).lstrip("#").replace(" ", "-").lower()


def tags(value):
    if not isinstance(value, list):
        raise Wrong("tags must be a list")
    found = [_tag(text) for text in value[:MOST_TAGS]]
    return list(dict.fromkeys(tag for tag in found if tag))


def checklist(value):
    if not isinstance(value, list):
        raise Wrong("steps must be a list")
    steps = [step for step in map(_step, value[:MOST_STEPS]) if line(step["text"])]
    return [
        {"id": str(step.get("id") or new_id())[:20], "text": line(step["text"], 300), "done": bool(step.get("done"))}
        for step in steps
    ]


def _step(value):
    if isinstance(value, str):
        return {"text": value}
    if not isinstance(value, dict) or "text" not in value:
        raise Wrong('a step must be a text, or {"text": "..."}')
    return value

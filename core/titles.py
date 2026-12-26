"""The title of a block as it leaves the calendar: in the feed, in Google and in a reminder."""


def outside(block, with_age=False):
    """The days that are left are never in it: they are old tomorrow. A year of birth stays in the calendar."""
    if block["kind"] == "special":
        special = block["special"]
        age = f" ({special['years']})" if with_age and special["years"] else ""
        return f"{special['icon']} {block['title']}{age}"
    done_mark = "✓ " if block["state"] == "done" else ""
    return done_mark + with_task_above(block)


def with_task_above(block):
    """The title of a card of the agents stays here. The field "outside" has the words that can go out."""
    title, _ = block.get("outside", (block["title"], None))
    return task_above(block) + title


def task_above(block):
    """The start of the title of a subtask: "Poster: ", or nothing."""
    _, title = block.get("outside", (None, None))
    return f"{title}: " if title else ""

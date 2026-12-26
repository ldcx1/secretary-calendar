"""The subtasks of a task, for the planner. When they have a length, they get the times and not the task above them."""

from itertools import takewhile


def has_hour(row):
    return bool(row["start"]) and not row["all_day"]


def place_and_list(task, above):
    """The place and the list of a task. What a subtask does not have, it takes from the tasks above it."""
    chain = (task, *above)
    place = next((row["place_id"] for row in chain if row["place_id"]), None)
    list_id = next((row["list_id"] for row in chain if row["list_id"] != "inbox"), "inbox")
    return place, list_id


class SubtasksWithLength:
    def __init__(self, cal):
        self.cal = cal
        self.known = {}

    def below(self, key):
        if key not in self.known:
            subtasks = self.cal.below(key)
            self.known[key] = [row for row in subtasks if row["kind"] == "task" and self.cal.length(row)]
        return self.known[key]

    def above(self, task):
        """The task above this one, the one above that, ..."""
        chain = []
        while task and task["parent_id"]:
            task = self.cal.store.get("item", task["parent_id"])
            if task:
                chain.append(task)
        return chain

    def split(self, chosen, open_tasks):
        """What gets a time: each chosen task, or its subtasks. The parts of one task stay together, in their order."""
        chosen_ids = {task["id"] for task in chosen}
        found = {}
        for task in chosen:
            together = [task]
            if task["parent_id"]:
                siblings = self.cal.below(task["parent_id"])
                together = [open_tasks[row["id"]] for row in siblings if row["id"] in chosen_ids]
            for one in together:
                for part in self._parts(one, open_tasks):
                    found.setdefault(part["id"], part)
        return list(found.values())

    def _parts(self, task, open_tasks):
        """The task itself, or the subtasks at the lowest level that have no hour yet."""
        subtasks = self.below(task["id"])
        if not subtasks:
            return [task]
        parts = []
        for row in subtasks:
            if row["id"] in open_tasks and not has_hour(row):
                parts += self._parts(open_tasks[row["id"]], open_tasks)
        return parts

    def last_before(self, task, open_tasks, planned_ends):
        """Of the subtasks before this one, the one that ends last: (title, end), or None when none has an hour."""
        if not task["parent_id"]:
            return None
        found = []
        for row in takewhile(lambda sibling: sibling["id"] != task["id"], self.cal.below(task["parent_id"])):
            sibling = open_tasks.get(row["id"])
            if sibling and row["id"] in planned_ends:
                found.append((sibling["title"], planned_ends[row["id"]]))
            elif sibling and has_hour(sibling):
                found.append((sibling["title"], sibling["end"]))
        return max(found, key=lambda title_and_end: title_and_end[1], default=None)

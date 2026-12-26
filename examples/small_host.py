"""A small program around the calendar, to copy. Each part is a stand-in: put your own system in its place, and leave
out what you do not have. docs/host.md describes each method.

  python3 -m examples.small_host --data FOLDER --no-login"""

import json
import threading
import time

from core import host, serve
from core.clock import Wrong


class SmallBoard:
    def __init__(self):
        self.all = {}

    def works(self):
        return True

    def later(self):
        return False  # so card_at() and card_go() are not needed

    def boards(self):
        return [{"slug": "main", "name": "Main board"}]

    def cards(self, slug, since=0):
        return list(self.all.values())

    def card(self, slug, key):
        return self.all.get(key)

    def card_new(self, agent, slug, title, body, wait=False):
        key = f"card-{len(self.all) + 1}"
        run = {"id": key, "agent": agent, "start": int(time.time()), "end": None, "state": "running", "said": ""}
        empty = {"until": None, "asks": None, "since": None, "why": "", "result": ""}
        self.all[key] = {"id": key, "title": title, "agent": agent, "status": "running", "runs": [run], **empty}
        threading.Timer(5, self._finish, [self.all[key]]).start()  # the work of the agent
        return key, "main"

    def card_stop(self, slug, card, why):
        card.update(status="blocked", why=why, asks="question", since=int(time.time()))
        card["runs"][0].update(end=int(time.time()), state="blocked")

    def _finish(self, card):
        if card["status"] == "running":
            card.update(status="done", result="There was nothing to do.")
            card["runs"][0].update(end=int(time.time()), state="completed")


class SmallTalk:
    """The agent asks one tool of the calendar, and answers with one sentence."""

    def __init__(self):
        self.all = {}

    def create(self, agent, title):
        session = f"talk-{time.time_ns()}"
        self.all[session] = {"messages": [], "running": False}
        return session

    def read(self, agent, session):
        return self.all[session]  # a KeyError says that the talk is gone

    def send(self, agent, session, text, facts, use_tool):
        self.all[session]["messages"].append({"role": "user", "content": text})
        self.all[session]["running"] = True
        threading.Thread(target=self._answer, args=(self.all[session], use_tool), daemon=True).start()

    def _answer(self, talk, use_tool):
        tasks = json.loads(use_tool("calendar_tasks", {"when": "today"}))["tasks"]
        talk["messages"].append({"role": "assistant", "content": f"You have {len(tasks)} open tasks today."})
        talk["running"] = False

    def stop(self, agent, session):
        self.all[session] = {"messages": [*self.all[session]["messages"]], "running": False}  # a late answer is lost

    def drop(self, agent, session):
        self.all.pop(session, None)


class SmallHost(host.Host):
    name = "Small Host"
    board = SmallBoard()
    talk = SmallTalk()

    def agents(self):
        return [{"name": "echo", "is_default": True}]

    def model(self, instructions, data, schema):
        """Ask your language model here. This one only writes the title of a task with a large first letter."""
        task = json.loads(data).get("task")
        if not task:
            raise Wrong("this small model can only make a task clearer")
        return {"title": task["title"][:1].upper() + task["title"][1:], "why": "A title starts with a large letter"}


if __name__ == "__main__":
    serve.main(SmallHost())

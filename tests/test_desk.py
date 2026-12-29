"""The default list: its key is "inbox", its name is "Desk", and a person can give it another name."""

import contextlib
import pathlib
import re
import sqlite3

from core import importer, quick, sample, tool_answers
from core.calendar import Calendar
from core.clock import Wrong
from tests.base import Case

ROOT = pathlib.Path(__file__).parent.parent
TEXT_ON_A_PAGE = re.compile(r">[^<>{}=;]*\binbox\b|['\"][^'\"=]*\bInbox\b|['\"][^'\"=]* inbox\b")
OLDER = """
CREATE TABLE item (id TEXT PRIMARY KEY, title TEXT);
CREATE TABLE list (id TEXT PRIMARY KEY, name TEXT, color TEXT, ord INTEGER, agent TEXT);
"""


class WithLists(Case):
    def names(self, cal=None):
        return {row["id"]: row["name"] for row in (cal or self.cal).store.all("list")}

    def rename(self, name):
        self.cal.put_simple("list", {"id": "inbox", "name": name}, "you")


class Name(WithLists):
    def test_the_first_start(self):
        self.assertEqual(self.names(), {"inbox": "Desk"})

    def test_it_stays_and_the_message_has_its_name(self):
        self.rename("Errands")
        with self.assertRaisesRegex(Wrong, "the list Errands stays"):
            self.cal.drop_simple("list", "inbox", "you")

    def after_the_upgrade(self, *lists):
        path = self.folder / f"older-{len(lists)}-{lists[0][1]}.db"
        with contextlib.closing(sqlite3.connect(path)) as db:
            db.executescript(OLDER)
            db.executemany("INSERT INTO list VALUES (?, ?, 'blue', 0, 'propose')", lists)
            db.execute("PRAGMA user_version = 2")
            db.commit()
        return self.names(Calendar(path))

    def test_older_data_gets_the_name(self):
        self.assertEqual(self.after_the_upgrade(("inbox", "Inbox")), {"inbox": "Desk"})

    def test_a_name_that_the_person_gave_stays(self):
        self.assertEqual(self.after_the_upgrade(("inbox", "Errands")), {"inbox": "Errands"})
        mine = {"inbox": "Errands", "a": "Inbox"}
        self.assertEqual(self.after_the_upgrade(*mine.items()), mine)

    def test_a_list_with_the_new_name_is_there_already(self):
        both = {"inbox": "Inbox", "a": "desk"}
        self.assertEqual(self.after_the_upgrade(*both.items()), both)

    def test_another_start_does_not_take_a_name_away(self):
        """A person who likes the word gives it to the list again."""
        self.rename("Inbox")
        self.assertEqual(self.names(Calendar(self.cal.store.path)), {"inbox": "Inbox"})


class Import(WithLists):
    FILE = "taskId,Title,List Name\n1,Call the plumber,Inbox\n2,Buy a lamp,\n3,Cut the hedge,Garden\n"

    def import_file(self):
        found = importer.look(self.cal, self.FILE)
        importer.run(self.cal, self.FILE, "you")
        names = self.names()
        where = {row["title"]: (row["list_id"], names[row["list_id"]]) for row in self.cal.store.all("item")}
        return found["lists"], where

    def test_both_go_to_the_desk(self):
        counted, where = self.import_file()
        self.assertEqual(counted, {"Desk": 2, "Garden": 1})
        self.assertEqual(where["Call the plumber"], ("inbox", "Desk"))
        self.assertEqual(where["Buy a lamp"], ("inbox", "Desk"))
        self.assertEqual(sorted(self.names().values()), ["Desk", "Garden"])

    def test_also_when_the_person_gave_it_another_name(self):
        self.rename("Errands")
        counted, where = self.import_file()
        self.assertEqual(counted, {"Errands": 2, "Garden": 1})
        self.assertEqual((where["Call the plumber"][0], where["Buy a lamp"][0]), ("inbox", "inbox"))

    def test_a_list_of_the_person_with_this_name_comes_first(self):
        mine = self.cal.put_simple("list", {"name": "Inbox"}, "you")["id"]
        counted, where = self.import_file()
        self.assertEqual(counted, {"Inbox": 1, "Desk": 1, "Garden": 1})
        self.assertEqual((where["Call the plumber"][0], where["Buy a lamp"][0]), (mine, "inbox"))


class InWords(WithLists):
    def quick(self, text):
        return quick.read(text, self.cal.now(), self.cal.store.all("list"))

    def test_an_agent_and_a_line_find_it_by_both_names(self):
        for name in ("Desk", "desk", "inbox", "Inbox"):
            self.assertEqual(tool_answers.ids_of_list(self.cal, name), ["inbox"])
            self.assertEqual(self.quick(f"Call the plumber ~{name}")["list_id"], "inbox")

    def test_a_list_of_the_person_with_this_name_comes_first(self):
        mine = self.cal.put_simple("list", {"name": "Inbox"}, "you")["id"]
        self.assertEqual(tool_answers.ids_of_list(self.cal, "inbox"), [mine])
        self.assertEqual(self.quick("Call the plumber ~inbox")["list_id"], mine)


class OldName(WithLists):
    def test_the_sample_does_not_show_it(self):
        sample.fill(self.cal)
        with contextlib.closing(sqlite3.connect(self.cal.store.path)) as db:
            text = "\n".join(db.iterdump())
        self.assertIn("'Desk'", text)
        self.assertNotIn("Inbox", text)

    def test_no_page_shows_it(self):
        folders = ("web/src", "website/pages", "website/demo", "website/look", "docs")
        files = [path for folder in folders for path in (ROOT / folder).rglob("*") if path.is_file()]
        files += [ROOT / "README.md", ROOT / "API.md", ROOT / "website" / "readme.js"]
        found = []
        for path in files:
            if path.suffix in (".jsx", ".js", ".md", ".html", ".json", ".txt"):
                found += [f"{path}: {words[0]}" for words in TEXT_ON_A_PAGE.finditer(path.read_text())]
        self.assertEqual(found, [])

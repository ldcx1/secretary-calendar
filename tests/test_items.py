"""Tasks and events: how they are added, changed, removed, filtered and undone."""

from unittest import mock

from core import api, clock
from core.calendar import Calendar
from core.clock import Wrong
from tests.base import Case


class Items(Case):
    def test_length_and_end(self):
        key = self.add("Call", "2026-12-24T09:00", 45)
        self.assertEqual(self.blocks("2026-12-24"), [("Call", "2026-12-24T09:00", "2026-12-24T09:45", "open")])
        self.cal.change(key, {"start": "2026-12-25T10:00"}, "you")
        self.assertEqual(self.blocks("2026-12-25"), [("Call", "2026-12-25T10:00", "2026-12-25T10:45", "open")])

    def test_refused(self):
        for bad in (
            {"title": " "},
            {"title": "x", "start": "tomorrow"},
            {"title": "x", "start": "2026-12-24T09:00", "end": "2026-12-24T08:00"},
            {"title": "x", "color": "url(x)"},
            {"title": "x", "start": "2026-13-01"},
            {"title": "x", "surprise": 1},
            {"title": "x", "rrule": "FREQ=DAILY"},
            {"title": "x", "minutes": -3},
            {"title": "x", "start": "2026-12-24T09:00+02:00"},
            {"title": "x", "tz": "Mars/Base"},
            {"title": "x", "list_id": "none"},
            {"title": "x", "checklist": [{"title": "Cake"}]},
        ):
            with self.assertRaises(Wrong, msg=str(bad)):
                self.cal.add(bad, "you")

    def test_a_step_can_be_a_text(self):
        key = self.add("Party", checklist=["Cake", {"text": "Candles", "done": True}, {"text": " "}])
        steps = [(step["text"], step["done"]) for step in self.cal.item(key)["checklist"]]
        self.assertEqual(steps, [("Cake", False), ("Candles", True)])

    def test_hidden_characters_go_away(self):
        key = self.add("Pay\u202e the\x00 rent\nnow \ud83d")
        self.assertEqual(self.cal.item(key)["title"], "Pay the rent now")

    def test_done_takes_the_tasks_below(self):
        up = self.add("Move house")
        down = self.add("Pack books", parent_id=up)
        self.cal.set_state(up, "done", "you")
        self.assertEqual(self.cal.item(down)["state"], "done")
        with self.assertRaises(Wrong):
            self.cal.change(up, {"parent_id": down}, "you")

    def test_two_steps_that_are_ticked_at_the_same_moment(self):
        key = self.add("Party", checklist=["Cake", "Candles"])
        cake, candles = (step["id"] for step in self.cal.item(key)["checklist"])
        phone = Calendar(self.folder / "data.db")
        ticks_of_the_phone = [lambda: phone.tick(key, candles, True, "you")]
        change = self.cal.store.change

        def change_after_the_phone(who, title):
            if ticks_of_the_phone:
                ticks_of_the_phone.pop()()
            return change(who, title)

        with mock.patch.object(self.cal.store, "change", change_after_the_phone):
            self.cal.tick(key, cake, True, "you")
        self.assertEqual([step["done"] for step in self.cal.item(key)["checklist"]], [True, True])

    def test_bin(self):
        key = self.add("Old")
        self.cal.remove(key, "you")
        self.assertEqual((self.cal.tasks(), [i["title"] for i in self.cal.bin()]), ([], ["Old"]))
        self.cal.restore(key, "you")
        self.assertEqual(len(self.cal.tasks()), 1)

    def test_out_of_the_bin_comes_all_that_went_in_with_it(self):
        house = self.add("Move house")
        books = self.add("Pack books", parent_id=house)
        self.add("Buy boxes", parent_id=books)
        with mock.patch.object(clock, "stamp", return_value="2026-12-01T08:00:00Z"):
            self.cal.remove(self.add("Sell the car", parent_id=house), "you")
        self.cal.remove(house, "you")
        self.cal.restore(house, "you")
        self.assertEqual({task["title"] for task in self.cal.tasks()}, {"Move house", "Pack books", "Buy boxes"})
        self.assertEqual([item["title"] for item in self.cal.bin()], ["Sell the car"])

    def test_an_empty_bin_comes_back_with_undo(self):
        key = self.add("Bins", "2026-12-23T08:00", 30, rrule="FREQ=DAILY")
        self.cal.change(key, {"start": "2026-12-24T09:00", "end": "2026-12-24T09:30"}, "you", "2026-12-24", "one")
        self.cal.remove(key, "you")
        self.cal.empty_bin("you")
        self.assertEqual((self.cal.bin(), self.cal.store.all("item"), self.cal.store.all("occ")), ([], [], []))
        self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")
        self.cal.restore(key, "you")
        self.assertEqual(self.starts("2026-12-23", "2026-12-25"), ["2026-12-23T08:00", "2026-12-24T09:00"])

    def test_a_copy_is_a_new_open_task_without_the_repeat(self):
        key = self.add("Bins", "2026-12-23T08:00", 30, rrule="FREQ=DAILY", note="The blue one", tags=["home"])
        copy = self.cal.copy(key, "you", "2026-12-26T09:00")
        same = {name: copy[name] for name in ("title", "note", "tags", "rrule", "state", "start", "end")}
        self.assertEqual(
            same,
            {
                "title": "Bins",
                "note": "The blue one",
                "tags": ["home"],
                "rrule": None,
                "state": "open",
                "start": "2026-12-26T09:00",
                "end": "2026-12-26T09:30",
            },
        )
        done = self.add("Call", "2026-12-23T09:00", 20)
        self.cal.set_state(done, "done", "you")
        self.assertEqual(self.cal.copy(done, "you")["state"], "open")

    def test_a_folder_or_a_section_goes_and_what_is_in_it_stays(self):
        folder = self.cal.put_simple("folder", {"name": "Home"}, "you")["id"]
        garden = self.cal.put_simple("list", {"name": "Garden", "folder_id": folder}, "you")["id"]
        section = self.cal.put_simple("section", {"name": "Spring", "list_id": garden}, "you")["id"]
        key = self.add("Rake", list_id=garden, section_id=section)
        self.cal.drop_simple("section", section, "you")
        self.cal.drop_simple("folder", folder, "you")
        self.assertEqual((self.cal.item(key)["list_id"], self.cal.item(key)["section_id"]), (garden, None))
        self.assertIsNone(self.cal.store.get("list", garden)["folder_id"])

    def test_a_list_goes_and_its_tasks_are_in_the_bin(self):
        where = self.cal.put_simple("list", {"name": "Garden", "color": "green"}, "you")["id"]
        self.add("Rake", list_id=where)
        self.cal.drop_simple("list", where, "you")
        self.assertEqual([i["title"] for i in self.cal.bin()], ["Rake"])
        with self.assertRaises(Wrong):
            self.cal.drop_simple("list", "inbox", "you")

    def test_what_was_in_the_bin_before_its_list_went_comes_back_into_the_inbox(self):
        where = self.cal.put_simple("list", {"name": "Garden"}, "you")["id"]
        section = self.cal.put_simple("section", {"name": "Spring", "list_id": where}, "you")["id"]
        key = self.add("Rake", list_id=where, section_id=section)
        with mock.patch.object(clock, "stamp", return_value="2026-12-01T08:00:00Z"):
            self.cal.remove(key, "you")
        self.cal.drop_simple("list", where, "you")
        self.assertEqual(self.cal.item(key)["deleted_at"], "2026-12-01T08:00:00Z", "only with the ones of its time")
        self.cal.restore(key, "you")
        self.assertEqual([self.cal.item(key)[field] for field in ("list_id", "section_id")], ["inbox", None])

    def names(self, query):
        return sorted(task["title"] for task in self.cal.tasks(query))

    def test_filters(self):
        self.add("Yesterday", "2026-12-22")
        self.add("All day", "2026-12-23")
        self.add("Now", "2026-12-23T12:00", tags=["a"], priority=5)
        self.add("Some day")
        self.assertEqual(self.names({"when": "overdue"}), ["Yesterday"])
        self.assertEqual(self.names({"when": "today"}), ["All day", "Now", "Yesterday"])
        self.assertEqual(self.names({"when": "none"}), ["Some day"])
        self.assertEqual(self.names({"tags": ["a"], "priority": [5]}), ["Now"])

    def test_the_search_reads_all_that_you_wrote(self):
        self.add("Paint the fence", note="Green, two coats", tags=["garden"], checklist=[{"text": "Buy brushes"}])
        self.add("Paint the door")
        self.assertEqual(self.names({"text": "PAINT"}), ["Paint the door", "Paint the fence"])
        for words in ("two coats", "garden", "brushes", "brushes paint"):
            self.assertEqual(self.names({"text": words}), ["Paint the fence"], words)
        self.assertEqual(self.names({"text": "door brushes"}), [])

    def test_a_repeat_in_a_list_shows_what_was_changed_on_its_day(self):
        key = self.add(
            "Clean", "2026-12-23T18:00", 30, rrule="FREQ=DAILY", checklist=[{"text": "Floor"}, {"text": "Desk"}]
        )
        self.cal.set_state(key, "done", "you", "2026-12-23")
        self.cal.change(
            key,
            {
                "start": "2026-12-26T09:00",
                "end": "2026-12-26T09:45",
                "title": "Clean twice",
                "checklist": [{"text": "Floor", "done": True}],
            },
            "you",
            "2026-12-24",
            "one",
        )
        (task,) = self.cal.tasks({})
        self.assertEqual(
            (task["title"], task["start"], task["end"], task["steps"], task["key"]),
            ("Clean twice", "2026-12-26T09:00", "2026-12-26T09:45", [1, 1], "2026-12-24"),
        )
        self.assertEqual(self.cal.tasks({"when": "tomorrow"}), [], "it is not on this day any more")

    def test_one_day_of_a_repeat_has_its_own_fields(self):
        key = self.add("Clean", "2026-12-23T18:00", 30, rrule="FREQ=DAILY", note="Each day")
        self.cal.change(key, {"note": "Only today"}, "you", "2026-12-24", "one")
        for query, note in (
            ({"day": "2026-12-24"}, "Only today"),
            ({"day": "2026-12-25"}, "Each day"),
            ({}, "Each day"),
        ):
            self.assertEqual(api.call(self.cal, "GET", f"/item/{key}", query)["note"], note)

    def test_another_zone(self):
        self.add("Call Lisbon", "2026-12-24T09:00", 30, tz="Europe/Lisbon", kind="event")
        self.assertEqual(self.starts("2026-12-24"), ["2026-12-24T11:00"])

    def test_the_page_speaks_the_zone_of_the_calendar(self):
        key = self.add("Call New York", "2026-12-24T09:00", 30, tz="America/New_York")
        self.assertEqual(self.starts("2026-12-24"), ["2026-12-24T16:00"])
        api.call(
            self.cal, "PATCH", f"/item/{key}", None, {"set": {"start": "2026-12-24T18:00", "end": "2026-12-24T18:30"}}
        )
        self.assertEqual(self.starts("2026-12-24"), ["2026-12-24T18:00"])
        self.assertEqual(self.cal.item(key)["start"], "2026-12-24T11:00")

    def test_colour_by_list_priority_or_tag(self):
        self.add("Pay", "2026-12-24T09:00", 30, priority=5, tags=["home"])

        def color():
            return self.cal.range("2026-12-24", "2026-12-25")["blocks"][0]["color"]

        self.assertEqual(color(), "blue")
        self.cal.set_settings({"color_by": "priority"}, "you")
        self.assertEqual(color(), "red")
        self.cal.set_settings({"color_by": "tag"}, "you")
        self.assertNotEqual(color(), "gray")
        with self.assertRaises(Wrong):
            self.cal.set_settings({"color_by": "url(x)"}, "you")


class Undo(Case):
    def test_undo(self):
        key = self.add("Call", "2026-12-24T09:00", 45)
        self.cal.change(key, {"start": "2026-12-25T10:00"}, "you")
        last = self.cal.store.changes(1)[0]
        self.cal.store.undo(last["id"], "you")
        self.assertEqual(self.starts("2026-12-24"), ["2026-12-24T09:00"])
        with self.assertRaises(Wrong):
            self.cal.store.undo(last["id"], "you")

    def test_undo_stops_when_there_is_a_newer_change(self):
        key = self.add("Call", "2026-12-24T09:00", 45)
        self.cal.change(key, {"title": "Call Ana"}, "agent:helper")
        first = self.cal.store.changes(1)[0]
        self.cal.change(key, {"title": "Call Ben"}, "you")
        with self.assertRaises(Wrong):
            self.cal.store.undo(first["id"], "you")
        self.assertEqual(self.cal.item(key)["title"], "Call Ben")

    def test_a_fault_saves_nothing(self):
        with self.assertRaises(Wrong), self.cal.store.change("you", "two"):
            self.add("One")
            self.cal.add({"title": ""}, "you")
        self.assertEqual(self.cal.tasks(), [])

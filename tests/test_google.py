"""The copy in a Google calendar, against a false Google (google_server.py). No test speaks with the real one."""

import json
from unittest import mock

from core import google
from core.clock import Wrong
from core.google import door
from core.google.event import wanted_entries
from core.google.round import MOST_NAMES
from tests.base import Case
from tests.google_server import Google, span


class Copying(Case):
    def setUp(self):
        super().setUp()
        self.google = Google()
        self.waits = []
        address = self.google.address
        patch = mock.patch.multiple(door, API=address, TOKEN=f"{address}/token", REVOKE=f"{address}/revoke")
        patch.start()
        self.addCleanup(patch.stop)
        self.key = self.folder / "google-token"
        self.key.write_text(
            json.dumps({"client_id": "client-1", "client_secret": "secret-1", "refresh_token": self.google.refresh})
        )
        self.set(on=True)

    def tearDown(self):
        self.google.stop()
        super().tearDown()

    def set(self, **more):
        self.cal.set_settings({"google": more}, "you")

    def door(self):
        return google.Door(self.key, self.waits.append)

    def go(self):
        return google.once(self.cal, self.door())

    def writes(self):
        """The writes to Google in one more round."""
        self.google.log.clear()
        self.go()
        return [
            (method, path.rpartition("/")[2])
            for method, path, _ in self.google.log
            if method != "GET" and path != "/token"
        ]

    def titles(self):
        return sorted(self.google.shown())

    def event_on(self, day):
        return next(event for event in self.google.events() if event["start"]["dateTime"].startswith(day))

    def item(self, key):
        return self.cal.store.get("item", key)

    def count_deleted(self, keys):
        return sum(self.item(key)["deleted_at"] is not None for key in keys)


class There(Copying):
    def days(self):
        return sorted(event["start"]["date"] for event in self.google.events())

    def test_a_plan_that_goes_back_and_forth_does_not_cost_more_each_time(self):
        """In Google the name of a deleted event is never free again. After more plans than names to try (60), each day
        is still there."""
        home, lake = self.place("Home"), self.place("Lake", "cyan")
        self.cal.set_week([[["00:00", home]]] * 7, "2026-12-28", "you")
        self.set(places=True)
        self.go()
        days = self.days()
        costs = []
        for _ in range(MOST_NAMES + 1):
            key = self.cal.put_stay({"place": lake, "first": "2027-01-04", "last": "2027-01-05"}, "you")["id"]
            self.go()
            self.cal.drop_stay(key, "you")
            costs.append(len(self.writes()))
        self.assertEqual(set(costs), {3}, "one delete and two new events")
        self.assertEqual(self.days(), days)

    def test_a_quiet_round_looks_one_time_at_the_calendar(self):
        self.add("Call Ana", "2026-12-24T14:37", 23)
        self.go()
        self.go()  # Google tells the program about its own new event
        with mock.patch("core.google.round.wanted_entries", side_effect=wanted_entries) as look:
            self.assertEqual(self.writes(), [])
        self.assertEqual(look.call_count, 1)

    def test_one_event_for_each_block_and_no_loop(self):
        self.add("Call Ana", "2026-12-24T14:37", 23)
        self.add("Fair", "2026-12-28", end="2026-12-30", all_day=True)
        self.add("Mail", "2026-12-21T09:00", 15, rrule="FREQ=WEEKLY;BYDAY=MO,TH")
        self.add("No day")
        self.habit("Run", time="18:00", goal={"kind": "days", "days": [2]})
        self.go()
        events = list(self.google.only["events"].values())
        ana = self.google.shown()["Call Ana"]
        self.assertEqual(
            (ana["start"]["dateTime"], ana["end"]["dateTime"], ana["start"]["timeZone"]),
            ("2026-12-24T12:37:00Z", "2026-12-24T13:00:00Z", "Europe/Athens"),
        )
        self.assertEqual(
            (self.google.shown()["Fair"]["start"], self.google.shown()["Fair"]["end"]),
            ({"date": "2026-12-28"}, {"date": "2026-12-30"}),
        )
        self.assertGreater(sum(e["summary"] == "Mail" for e in events), 45)
        self.assertGreater(sum(e["summary"] == "Run" for e in events), 20)
        self.assertFalse(any("recurrence" in e for e in events))
        self.assertNotIn("No day", self.google.shown())
        for _ in range(3):
            self.assertEqual(self.writes(), [], "what we sent does not come back, and nothing is sent again")
        self.assertEqual(len(self.google.only["events"]), len(events))
        self.assertEqual([c["title"] for c in self.cal.store.changes(9) if c["who"] == "google"], [])

    def test_what_a_day_shows(self):
        home, studio = self.place("Home"), self.place("Studio")
        work = self.cal.put_simple("list", {"name": "Work", "google": "busy"}, "you")["id"]
        mine = self.cal.put_simple("list", {"name": "Mine", "google": "none"}, "you")["id"]
        self.add("Done thing", "2026-12-23T09:00", 30, note="secret text", place_id=home)
        self.cal.set_state(self.cal.store.all("item")[0]["id"], "done", "you")
        self.add("Secret project", "2026-12-23T11:00", 30, list_id=work, note="secret text", place_id=home)
        self.add("Diary", "2026-12-23T12:00", 30, list_id=mine)
        self.cal.set_places(["2026-12-23"], [["00:00", home], ["13:00", studio]], "you")
        self.go()
        self.assertEqual(self.titles(), ["Busy", "✓ Done thing"])
        self.assertEqual(self.google.shown()["✓ Done thing"]["location"], "Home")
        text = json.dumps(self.google.only["events"])
        for word in ("secret text", "Secret project", "Diary"):
            self.assertNotIn(word, text)
        self.assertNotIn("location", self.google.shown()["Busy"])
        self.set(notes=True, places=True)
        self.go()
        self.assertEqual(self.google.shown()["✓ Done thing"]["description"], "secret text")
        self.assertNotIn("description", self.google.shown()["Busy"])
        self.assertEqual(self.google.shown()["Home, from 13:00 Studio"]["start"], {"date": "2026-12-23"})
        self.set(notes=False, places=False)
        self.cal.put_simple("list", {"id": work, "google": "none"}, "you")
        self.go()
        self.assertEqual(self.titles(), ["✓ Done thing"])
        self.assertNotIn("secret text", json.dumps(self.google.shown()))

    def test_an_entry_of_a_list_that_is_not_there_is_not_sent(self):
        mine = self.cal.put_simple("list", {"name": "Mine", "google": "none"}, "you")["id"]
        key = self.add("Mail", "2026-12-23T12:00", 30, rrule="FREQ=DAILY;COUNT=2")
        self.cal.change(key, {"title": "Diary", "list_id": mine}, "you", "2026-12-23", "one")
        self.habit("Run", time="18:00", goal={"kind": "days", "days": [2]})
        self.cal.drop_simple("list", mine, "you")
        self.go()
        self.assertEqual(self.titles(), ["Mail", "Run"])

    def test_a_special_day_never_sends_its_details_or_the_year(self):
        self.add(
            "Mira",
            kind="special",
            special={"type": "birthday", "month": 1, "day": 5, "year": 1996},
            note="Likes chess. 2025: a scarf",
        )
        self.set(notes=True)
        self.go()
        self.assertEqual(self.titles(), ["🎂 Mira"])
        self.assertEqual(self.google.shown()["🎂 Mira"]["start"], {"date": "2027-01-05"})
        for event in self.google.only["events"].values():
            self.assertEqual(
                set(event) - {"id", "etag", "status", "transparency", "extendedProperties"}, {"summary", "start", "end"}
            )
        self.cal.set_settings({"send_age": True}, "you")
        self.go()
        self.assertEqual(self.titles(), ["🎂 Mira (31)"])
        self.assertNotRegex(json.dumps(self.google.only["events"]), "1996|chess|scarf")

    def test_an_entry_far_ahead_is_there_and_an_old_one_goes(self):
        self.add("Far", "2028-05-01T10:00", 60)
        self.add("Old", "2026-12-10T10:00", 60)
        self.go()
        self.assertEqual(self.titles(), ["Far", "Old"])
        self.at("2027-01-20T10:00")
        self.assertEqual([m for m, _ in self.writes()], ["DELETE"])
        self.assertEqual(self.titles(), ["Far"])
        self.assertTrue(self.item(self.cal.store.all("item", "title = 'Old'")[0]["id"])["deleted_at"] is None)

    def test_summer_time(self):
        self.add("Early", "2027-03-26T08:00", 30, rrule="FREQ=DAILY;COUNT=5")
        self.add("Night", "2027-03-28T02:45", 45)  # 03:00 to 04:00 does not exist on this day
        self.go()
        hours = {e["start"]["dateTime"] for e in self.google.only["events"].values() if e["summary"] == "Early"}
        self.assertEqual(
            hours,
            {
                "2027-03-26T06:00:00Z",
                "2027-03-27T06:00:00Z",
                "2027-03-28T05:00:00Z",
                "2027-03-29T05:00:00Z",
                "2027-03-30T05:00:00Z",
            },
        )
        self.assertEqual(self.writes(), [])

    def test_what_the_person_set_in_google_stays(self):
        key = self.add("Call Ana", "2026-12-24T14:00", 30)
        self.go()
        self.google.edit(
            "Call Ana",
            colorId="7",
            reminders={"useDefault": False, "overrides": [{"method": "popup", "minutes": 3}]},
            description="my own text",
        )
        self.go()
        self.assertEqual(self.item(key)["note"], "")
        self.cal.change(key, {"start": "2026-12-24T16:00"}, "you")
        self.go()
        event = self.google.shown()["Call Ana"]
        self.assertEqual(
            (
                event["start"]["dateTime"],
                event["colorId"],
                event["description"],
                event["reminders"]["overrides"][0]["minutes"],
            ),
            ("2026-12-24T14:00:00Z", "7", "my own text", 3),
        )


class Back(Copying):
    def test_time_length_and_title_come_back_and_can_be_undone(self):
        key = self.add("Call Ana", "2026-12-24T14:37", 23)
        self.go()
        self.google.edit(
            "Call Ana", summary="Call Ana and Tom", **span("2026-12-25T16:41:00+02:00", "2026-12-25T17:00:00+02:00")
        )
        self.assertEqual(self.writes(), [], "a change of Google does not go back to Google")
        row = self.item(key)
        self.assertEqual(
            (row["title"], row["start"], row["end"], row["updated_by"]),
            ("Call Ana and Tom", "2026-12-25T16:41", "2026-12-25T17:00", "google"),
        )
        last = self.cal.store.changes(1)[0]
        self.assertEqual((last["who"], last["title"]), ("google", "Changed in Google: Call Ana"))
        self.cal.store.undo(last["id"], "you")
        self.go()
        self.assertEqual(self.google.shown()["Call Ana"]["start"]["dateTime"], "2026-12-24T12:37:00Z")
        self.assertEqual(self.writes(), [])

    def test_a_subtask_has_the_title_of_its_task_only_in_google(self):
        top = self.cal.add({"title": "Poster", "checklist": [{"text": "A step"}]}, "you")["id"]
        key = self.cal.add({"title": "Paper", "start": "2026-12-24T15:00", "parent_id": top}, "you")["id"]
        self.go()
        self.assertEqual(self.titles(), ["Poster: Paper"])
        self.assertNotIn("A step", json.dumps(self.google.shown()))
        self.google.edit("Poster: Paper", summary="Poster: Thick paper")
        self.go()
        self.assertEqual((self.item(key)["title"], self.titles()), ("Thick paper", ["Poster: Thick paper"]))

    def test_a_day_and_an_hour_change_into_each_other(self):
        key = self.add("Call Ana", "2026-12-24T14:00", 30)
        self.go()
        self.google.edit("Call Ana", **span("2026-12-26", "2026-12-27"))
        self.go()
        self.assertEqual((self.item(key)["start"], self.item(key)["all_day"]), ("2026-12-26", 1))
        self.google.edit("Call Ana", **span("2026-12-26T08:00:00Z", "2026-12-26T09:00:00Z"))
        self.go()
        self.assertEqual(
            (self.item(key)["start"], self.item(key)["end"], self.item(key)["all_day"]),
            ("2026-12-26T10:00", "2026-12-26T11:00", 0),
        )
        self.assertEqual(self.writes(), [])

    def test_one_day_of_a_repeat(self):
        key = self.add("Mail", "2026-12-21T09:00", 15, rrule="FREQ=DAILY;COUNT=5")
        self.go()
        self.google.change(self.event_on("2026-12-24"), **span("2026-12-24T18:00:00Z", "2026-12-24T18:15:00Z"))
        self.google.change(self.event_on("2026-12-25"), status="cancelled")
        self.assertEqual(self.writes(), [])
        self.assertEqual(
            self.starts("2026-12-21", "2026-12-28"),
            ["2026-12-21T09:00", "2026-12-22T09:00", "2026-12-23T09:00", "2026-12-24T20:00"],
        )
        self.assertEqual(self.item(key)["rrule"], "FREQ=DAILY;COUNT=5")

    def test_a_habit_moves_on_one_day_and_a_done_one_has_its_mark(self):
        key = self.habit("Run", time="18:00", goal={"kind": "days", "days": [2, 3]})
        self.cal.set_occurrence(key, "2026-12-23", {"state": "done"}, "you")
        self.go()
        self.assertEqual(self.google.shown()["✓ Run"]["start"]["dateTime"], "2026-12-23T16:00:00Z")
        moved = self.google.change(
            self.event_on("2026-12-24"), summary="Run far", **span("2026-12-24T05:10:00Z", "2026-12-24T06:00:00Z")
        )
        self.go()
        self.assertEqual(
            self.blocks("2026-12-24"),
            [("Run", "2026-12-24T07:10", "2026-12-24T08:00", "open")],
            "the name of a habit is for all days, so it stays",
        )
        self.assertNotIn("Run far", self.titles())
        self.google.change(self.google.only["events"][moved["id"]], status="cancelled")
        self.go()
        self.assertEqual(self.blocks("2026-12-24"), [])
        self.assertEqual(self.writes(), [])

    def test_a_delete_goes_to_the_bin_and_undo_sends_it_again(self):
        key = self.add("Call Ana", "2026-12-24T14:00", 30)
        self.go()
        self.google.delete("Call Ana")
        self.assertEqual(self.writes(), [])
        self.assertTrue(self.item(key)["deleted_at"])
        self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")
        self.go()
        self.assertEqual(self.titles(), ["Call Ana"])
        self.assertEqual(self.writes(), [])

    def test_out_of_the_bin_of_google(self):
        key = self.add("Call Ana", "2026-12-24T14:00", 30)
        self.go()
        event_id = self.google.shown()["Call Ana"]["id"]
        self.google.delete("Call Ana")
        self.go()
        self.google.restore(event_id)
        self.go()
        self.assertIsNone(self.item(key)["deleted_at"])
        self.assertEqual((self.titles(), self.writes()), (["Call Ana"], []))

    def test_a_repeat_that_the_phone_gives_to_an_entry(self):
        for back in (True, False):
            with self.subTest(back=back):
                self.set(back=back)
                title = f"Swim {back}"
                key = self.add(title, "2026-12-24T14:00", 30)
                self.go()
                self.google.edit(title, recurrence=["RRULE:FREQ=WEEKLY"], colorId="7")
                self.go()
                event = self.google.shown()[title]
                self.assertEqual((event.get("recurrence"), event["colorId"]), (None, "7"))
                self.assertIsNone(self.item(key)["rrule"])
                self.assertEqual(
                    self.cal.store.changes(1)[0]["title"],
                    f"Not taken from Google: {title}. Make a repeat in the calendar, not in Google",
                )
                self.assertEqual(self.writes(), [])

    def test_a_repeat_of_the_phone_that_began_long_ago_stays_there(self):
        """This program did not run for some weeks. To delete the first day would delete all days."""
        self.add("Swim", "2026-12-24T14:00", 30)
        self.go()
        self.google.edit("Swim", recurrence=["RRULE:FREQ=WEEKLY"])
        self.at("2027-02-20T10:00")
        self.go()
        self.google.edit("Swim", colorId="7")
        self.go()
        self.google.oldest_mark = 10**6
        self.go()
        self.assertEqual(self.google.shown()["Swim"]["recurrence"], ["RRULE:FREQ=WEEKLY"])

    def test_a_new_event(self):
        phone = self.cal.put_simple("list", {"name": "Phone"}, "you")["id"]
        self.set(list=phone)
        self.go()
        self.google.add(
            "Lunch <b>x</b>", "2026-12-24T12:05:00+02:00", "2026-12-24T13:00:00+02:00", description="with Tom"
        )
        self.google.add("Trip", "2027-02-01", "2027-02-04")
        self.google.add("Each week", "2026-12-24T09:00:00Z", "2026-12-24T10:00:00Z", recurrence=["RRULE:FREQ=WEEKLY"])
        self.google.add("Long ago", "2025-12-24T09:00:00Z", "2025-12-24T10:00:00Z")
        self.assertEqual([m for m, _ in self.writes()], [])
        rows = {row["title"]: row for row in self.cal.store.all("item")}
        self.assertEqual(sorted(rows), ["Lunch <b>x</b>", "Trip"])
        self.assertEqual(
            [rows["Lunch <b>x</b>"][field] for field in ("kind", "list_id", "start", "end", "created_by")],
            ["event", phone, "2026-12-24T12:05", "2026-12-24T13:00", "google"],
        )
        self.assertEqual((rows["Trip"]["start"], rows["Trip"]["end"]), ("2027-02-01", "2027-02-04"))
        self.assertEqual(google.state(self.cal)["others"], ["Each week"])
        self.assertIn("Each week", self.titles(), "what we cannot take stays in Google")
        self.cal.change(rows["Trip"]["id"], {"title": "Trip north"}, "you")
        self.go()
        self.assertIn("Trip north", self.titles())
        self.assertEqual(len(self.google.shown()), 4)

    def test_the_place_and_the_text_of_a_new_event_are_in_its_note(self):
        self.go()
        self.google.add(
            "Doctor",
            "2026-12-24T10:00:00Z",
            "2026-12-24T11:00:00Z",
            location="Main street 12",
            description="Bring the papers",
        )
        self.set(notes=True)
        self.assertEqual(self.writes(), [])
        [row] = self.cal.store.all("item")
        self.assertEqual(row["note"], "Main street 12\nBring the papers")
        self.at("2027-02-20T10:00")
        self.go()
        self.assertEqual((self.titles(), self.item(row["id"])["note"]), ([], row["note"]))

    def test_the_list_for_new_events_was_removed(self):
        phone = self.cal.put_simple("list", {"name": "Phone"}, "you")["id"]
        self.set(list=phone)
        self.cal.drop_simple("list", phone, "you")
        self.set(on=False)
        setting = self.cal.settings()["google"]
        self.assertEqual((setting["on"], setting["list"]), (False, "inbox"))
        with self.assertRaisesRegex(Wrong, "this list does not exist"):
            self.set(list=phone)

    def test_both_sides_changed(self):
        key = self.add("Call Ana", "2026-12-24T14:00", 30)
        self.go()
        self.google.edit("Call Ana", summary="From the phone")
        self.cal.change(key, {"start": "2026-12-24T17:00"}, "you")
        self.go()
        self.assertEqual((self.item(key)["title"], self.item(key)["start"]), ("Call Ana", "2026-12-24T17:00"))
        self.assertEqual(
            (self.titles(), self.google.shown()["Call Ana"]["start"]["dateTime"]),
            (["Call Ana"], "2026-12-24T15:00:00Z"),
        )
        self.assertEqual(
            self.cal.store.changes(1)[0]["title"], "Changed here and in Google: Call Ana. The version from here stays"
        )
        self.google.delete("Call Ana")
        self.cal.change(key, {"title": "Call Ana now"}, "you")
        self.go()
        self.assertIsNone(self.item(key)["deleted_at"])
        self.assertEqual((self.titles(), self.writes()), (["Call Ana now"], []))

    def test_only_busy_leaves_no_place_and_no_note_there(self):
        """The list gets this choice before the next round takes what the phone changed."""
        home = self.place("Home")
        self.set(notes=True)
        for back in (True, False):
            with self.subTest(back=back):
                self.set(back=back)
                list_id = self.cal.put_simple("list", {"name": "Work"}, "you")["id"]
                self.add("Secret", "2026-12-24T14:00", 30, list_id=list_id, place_id=home, note="secret text")
                self.go()
                self.google.edit("Secret", **span("2026-12-24T10:00:00Z", "2026-12-24T11:00:00Z"))
                self.cal.put_simple("list", {"id": list_id, "google": "busy"}, "you")
                self.go()
                self.assertEqual(self.titles(), ["Busy"])
                text = json.dumps(self.google.shown())
                self.assertNotIn("Home", text)
                self.assertNotIn("secret text", text)
                self.assertEqual(self.writes(), [])

    def test_a_new_event_in_a_list_with_only_busy(self):
        self.set(list=self.cal.put_simple("list", {"name": "Work", "google": "busy"}, "you")["id"])
        self.go()
        times = "2026-12-24T10:00:00Z", "2026-12-24T11:00:00Z"
        self.google.add("Doctor", *times, location="Main street 12", description="Bring the papers", colorId="7")
        self.go()
        event = self.google.shown()["Busy"]
        self.assertEqual([event.get(name) for name in ("location", "description", "colorId")], [None, None, "7"])
        [row] = self.cal.store.all("item")
        self.assertEqual((row["title"], row["note"]), ("Doctor", "Main street 12\nBring the papers"))

    def test_the_notes_stop_while_the_phone_changes_one(self):
        self.set(notes=True)
        self.add("Call Ana", "2026-12-24T14:00", 30, note="secret text")
        self.go()
        self.google.edit("Call Ana", description="secret text, and more")
        self.set(notes=False)
        self.go()
        self.assertNotIn("description", self.google.shown()["Call Ana"])

    def test_after_a_conflict_the_own_text_of_the_phone_stays(self):
        key = self.add("Call Ana", "2026-12-24T14:00", 30)
        self.go()
        self.google.edit("Call Ana", summary="From the phone", location="Main street 12", description="my own text")
        self.cal.change(key, {"start": "2026-12-24T17:00"}, "you")
        self.go()
        event = self.google.shown()["Call Ana"]
        self.assertEqual((event["location"], event["description"]), ("Main street 12", "my own text"))

    def test_changed_while_we_send(self):
        """Google gets a change between our look and our write: the etag says so, and we look again."""
        key = self.add("Call Ana", "2026-12-24T14:00", 30)
        self.go()
        self.cal.change(key, {"start": "2026-12-24T17:00"}, "you")
        send = door.http_ask
        changes_on_the_phone = []

        def ask(method, url, headers, data=None):
            if method == "PUT" and not changes_on_the_phone:
                changes_on_the_phone.append(self.google.edit("Call Ana", colorId="5"))
            return send(method, url, headers, data)

        with mock.patch.object(door, "http_ask", ask):
            self.go()
        event = self.google.shown()["Call Ana"]
        self.assertEqual(
            (event["start"]["dateTime"], event["colorId"], len(self.google.shown())), ("2026-12-24T15:00:00Z", "5", 1)
        )
        self.assertEqual(
            [c["title"] for c in self.cal.store.changes(9) if c["who"] == "google"],
            [],
            "a colour is not a second change",
        )

    def test_no_way_back(self):
        key = self.add("Call Ana", "2026-12-24T14:00", 30)
        self.set(back=False)
        self.go()
        self.google.edit("Call Ana", summary="From the phone")
        self.google.add("Lunch", "2026-12-24T12:00:00Z", "2026-12-24T13:00:00Z")
        self.go()
        self.assertEqual((self.item(key)["title"], self.titles()), ("Call Ana", ["Call Ana", "Lunch"]))
        self.google.delete("Call Ana")
        self.go()
        self.assertEqual(
            (self.item(key)["deleted_at"], self.titles(), len(self.cal.store.all("item"))),
            (None, ["Call Ana", "Lunch"], 1),
        )
        self.assertEqual(self.writes(), [])

    def test_a_new_list_starts_with_the_choice_of_the_settings(self):
        self.cal.set_settings({"google": {"new": "none"}}, "you")
        quiet = self.cal.put_simple("list", {"name": "Quiet"}, "you")
        self.assertEqual(
            (quiet["google"], self.cal.put_simple("list", {"name": "Work", "google": "busy"}, "you")["google"]),
            ("none", "busy"),
        )
        self.cal.set_settings({"google": {"new": "all"}}, "you")
        self.assertEqual(
            self.cal.put_simple("list", {"id": quiet["id"], "name": "Quiet things"}, "you")["google"], "none"
        )  # a list keeps its own choice
        with self.assertRaises(Wrong):
            self.cal.set_settings({"google": {"new": "some"}}, "you")

    def test_a_special_day_and_a_busy_list_do_not_take_a_title(self):
        work = self.cal.put_simple("list", {"name": "Work", "google": "busy"}, "you")["id"]
        key = self.add("Secret project", "2026-12-23T11:00", 30, list_id=work)
        day = self.add("Mira", kind="special", special={"type": "birthday", "month": 1, "day": 5})
        self.go()
        self.google.edit("Busy", summary="What is this", **span("2026-12-23T10:00:00Z", "2026-12-23T11:00:00Z"))
        self.google.delete("🎂 Mira")
        self.go()
        self.assertEqual(
            (self.item(key)["title"], self.item(key)["start"], self.item(day)["deleted_at"]),
            ("Secret project", "2026-12-23T12:00", None),
        )
        self.assertEqual((self.titles(), self.writes()), (["Busy", "🎂 Mira"], []))

"""Special days: when they are, what they count, and what never leaves the calendar."""

import json
from datetime import date

from core import assist, ics, importer, planner, propose, remind, special, tools
from core.clock import Wrong
from tests.base import Case

DETAILS = "Likes tea and long walks\nShoe size 39\n2024: a green scarf\n2025: a teapot"


class Special(Case):
    def day(self, title="Ada's birthday", start=None, **more):
        special = more.pop("special", {})
        if "type" not in special:
            special = {"type": "birthday", "month": 1, "day": 4, **special}
        return self.add(title, start, kind="special", special=special, **more)

    def payday(self, day, weekend="stay"):
        return self.day("Payday", special={"type": "payday", "day": day, "weekend": weekend})

    def countdown(self, title, start, after=False, **more):
        return self.day(title, start, special={"type": "countdown", "after": after}, **more)

    def seen(self, start, end):
        blocks = self.cal.item_blocks(date.fromisoformat(start), date.fromisoformat(end))
        blocks.sort(key=lambda block: block["start"])
        return [(b["title"], b["start"], b["special"]["years"]) for b in blocks if b["kind"] == "special"]

    def next(self):
        return [(b["title"], b["start"], b["special"]["years"]) for b in self.cal.specials()]


class When(Special):
    def test_the_age_before_and_on_the_day(self):
        self.day(special={"year": 1997})
        self.at("2027-01-03T23:59")
        self.assertEqual(self.next(), [("Ada's birthday", "2027-01-04", 30)])
        self.at("2027-01-04T00:00")
        self.assertEqual(self.next(), [("Ada's birthday", "2027-01-04", 30)])
        self.at("2027-01-05T00:00")
        self.assertEqual(self.next(), [("Ada's birthday", "2028-01-04", 31)])
        self.assertEqual(
            self.seen("1996-01-01", "1999-01-01"),
            [("Ada's birthday", "1997-01-04", None), ("Ada's birthday", "1998-01-04", 1)],
        )

    def test_without_a_year_there_is_no_age(self):
        self.day()
        self.assertEqual(self.next(), [("Ada's birthday", "2027-01-04", None)])

    def test_the_29th_of_february(self):
        a = self.day("A", special={"month": 2, "day": 29, "year": 1996})
        self.day("B", special={"month": 2, "day": 29, "leap": "after"})
        self.assertEqual(self.seen("2027-02-01", "2027-04-01"), [("A", "2027-02-28", 31), ("B", "2027-03-01", None)])
        self.assertEqual(self.seen("2028-02-01", "2028-04-01"), [("A", "2028-02-29", 32), ("B", "2028-02-29", None)])
        self.assertEqual(self.cal.item(a)["start"], "1996-02-29")
        with self.assertRaises(Wrong):
            self.day(special={"month": 2, "day": 29, "year": 1997})

    def test_payday(self):
        for day, weekend, want in (
            (31, "stay", ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]),
            (31, "before", ["2027-01-29", "2027-02-26", "2027-03-31", "2027-04-30"]),
            (31, "after", ["2027-02-01", "2027-03-01", "2027-03-31", "2027-04-30"]),
            ("last", "stay", ["2027-01-29", "2027-02-26", "2027-03-31", "2027-04-30"]),
            (25, "before", ["2027-01-25", "2027-02-25", "2027-03-25", "2027-04-23"]),
            (24, "after", ["2027-01-25", "2027-02-24", "2027-03-24", "2027-04-26"]),
        ):
            key = self.payday(day, weekend)
            self.assertEqual([s for _, s, _ in self.seen("2027-01-05", "2027-05-01")], want, (day, weekend))
            self.cal.remove(key, "you")
        self.payday(1, "before")  # Sunday 1 August: the day before is in July
        self.assertEqual([s for _, s, _ in self.seen("2027-07-20", "2027-08-10")], ["2027-07-30"])

    def test_a_countdown_goes_or_goes_on(self):
        self.countdown("Trip", "2026-12-25")
        self.countdown("New flat", "2026-12-20", after=True)
        self.countdown("Concert", "2026-12-24T19:30")
        self.assertEqual([t for t, _, _ in self.next()], ["Concert", "Trip", "New flat"])
        self.at("2026-12-26T08:00")
        self.assertEqual([t for t, _, _ in self.next()], ["New flat"])
        self.assertEqual(
            {
                (b["title"], b["all_day"], b["special"]["at"])
                for b in self.cal.item_blocks(date(2026, 12, 24), date(2026, 12, 26))
            },
            {("Trip", True, None), ("Concert", True, "19:30")},
        )

    def test_midnight_and_summer_time(self):
        self.countdown("Fair", "2027-03-28")  # the night when the clock goes one hour on
        for now, left in (
            ("2027-03-26T23:59", 2),
            ("2027-03-27T00:00", 1),
            ("2027-03-27T23:59", 1),
            ("2027-03-28T00:00", 0),
            ("2027-03-28T04:00", 0),
            ("2027-03-28T23:59", 0),
        ):
            self.at(now)
            answer = json.loads(tools.call(self.cal, "calendar_show", {"from": "2027-03-28"}, "agent:helper"))
            self.assertEqual(answer["days"]["2027-03-28"]["blocks"][0]["in_days"], left, now)

    def test_the_nearest_is_first(self):
        self.day("B")
        self.day("A")
        self.payday(25)
        self.countdown("Trip", "2027-06-01")
        self.assertEqual([t for t, _, _ in self.next()], ["Payday", "A", "B", "Trip"])

    def test_refused(self):
        for bad in (
            {"type": "party"},
            {"type": "birthday", "month": 13, "day": 1},
            {"type": "birthday", "month": 4, "day": 31},
            {"type": "birthday"},
            {"type": "payday", "day": 32},
            {"type": "countdown"},
            {"type": "birthday", "month": 1, "day": 1, "surprise": 2},
            {"type": "payday", "day": 1, "weekend": "never"},
            "birthday",
        ):
            with self.assertRaises(Wrong, msg=str(bad)):
                self.cal.add({"title": "x", "kind": "special", "special": bad}, "you")
        key = self.day()
        with self.assertRaises(Wrong):
            self.cal.set_state(key, "done", "you")
        self.assertEqual(
            [special.icon(t, "🎂") for t in ("✈️", "👩‍🎨", "abc", "<b>", "", "🎂🎂🎂🎂🎂🎂🎂🎂🎂🎂🎂")],
            ["✈️", "👩‍🎨", "🎂", "🎂", "🎂", "🎂"],
        )

    def test_it_takes_no_time_and_is_no_task(self):
        self.countdown("Trip", "2026-12-23T10:00")
        self.habit("Read", minutes=30)
        self.assertEqual(
            [x["start"] for x in planner.plan(self.cal, "2026-12-23", "2026-12-24")["lines"]], ["2026-12-23T10:00"]
        )
        self.assertEqual(self.cal.tasks({}), [])
        self.assertEqual([t["start"] for t in self.cal.tasks({"kinds": ["special"]})], ["2026-12-23"])

    def test_change_and_undo(self):
        key = self.day(special={"year": 1997}, note=DETAILS)
        self.cal.change(key, {"special": {"day": 5}}, "you")
        self.assertEqual(self.next(), [("Ada's birthday", "2027-01-05", 30)])
        self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")
        self.assertEqual(self.next(), [("Ada's birthday", "2027-01-04", 30)])
        self.cal.change(key, {"kind": "task"}, "you")  # a task is on the next day, not in the year of birth
        self.assertEqual((self.cal.item(key)["start"], self.cal.item(key)["special"]), ("2027-01-04", None))
        self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")
        self.assertEqual(self.cal.item(key)["special"]["year"], 1997)


class Details(Special):
    def test_the_text_stays_for_the_next_year(self):
        key = self.day(note=DETAILS)
        self.at("2028-01-01T10:00")
        self.assertEqual([c["text"] for c in self.cal.specials()], [DETAILS])
        self.assertEqual(self.cal.item(key)["note"], DETAILS)

    def test_the_text_and_the_year_never_leave(self):
        self.day(special={"year": 1997}, note=DETAILS)
        self.cal.set_settings(
            {"send_age": True, "remind_title": True, "ntfy": {"url": "https://ntfy.example", "topic": "t"}}, "you"
        )
        out = ics.feed(self.cal, notes=True).decode()
        self.assertIn("SUMMARY:🎂 Ada's birthday (30)", out)
        self.assertIn("DTSTART;VALUE=DATE:20270104", out)
        for word in ("teapot", "tea and", "Shoe", "1997", "days"):
            self.assertNotIn(word, out)
        self.at("2027-01-03T09:00")
        sent = [remind.message(self.cal, r) for r in remind.due(self.cal)]
        self.assertEqual(sent, ["Tomorrow  Ada's birthday"])
        self.cal.set_settings({"send_age": False}, "you")
        self.assertIn("SUMMARY:🎂 Ada's birthday\r\n", ics.feed(self.cal).decode())

    def test_reminders(self):
        self.day(special={"year": 1997})
        self.payday(28)
        self.countdown("Trip", "2027-01-04T19:30")
        found = []
        for now in ("2026-12-28T08:59", "2026-12-28T09:00", "2027-01-03T09:00", "2027-01-04T09:00", "2027-01-04T19:30"):
            self.at(now)
            found.append(sorted(r["title"] for r in remind.due(self.cal)))
        self.assertEqual(found, [[], ["Ada's birthday"], ["Ada's birthday", "Trip"], ["Ada's birthday"], []])
        own = self.day("Bea's birthday", special={"day": 20}, remind=[14 * 1440 - 600, -600])
        self.at("2027-01-06T10:00")
        self.assertEqual([r["title"] for r in remind.due(self.cal)], ["Bea's birthday"])
        self.assertEqual(self.cal.item(own)["remind"], [-600, 14 * 1440 - 600])

    def test_ideas_know_the_text_and_repeat_no_gift(self):
        key = self.day(special={"year": 1997}, note=DETAILS)
        asked = []

        def model(instructions, data, schema):
            asked.append(json.loads(data))
            return {
                "title": "Choose a gift for Ada",
                "ideas": ["A teapot", "A walk by the sea", "a green scarf"],
                "days_before": 10,
                "why": "Time to order it.",
            }

        title, lines, _ = assist.run(self.cal, model, "prepare", {"ids": [key]})
        self.assertEqual(
            (title, asked[0]["details"], asked[0]["special_day"]["date"], asked[0]["special_day"]["years"]),
            ("Ideas: Ada's birthday", DETAILS, "2027-01-04", 30),
        )
        self.assertEqual(
            (lines[0]["start"], [c["text"] for c in lines[0]["item"]["checklist"]]),
            ("2026-12-25", ["A walk by the sea"]),
        )
        self.assertNotIn("teapot", str(lines))

    def agent_changes(self, title, changes):
        answer = tools.call(self.cal, "calendar_change", {"title": title, "changes": changes}, "agent:helper")
        return json.loads(answer)

    def test_an_agent_adds_a_line_only_after_a_yes(self):
        key = self.day(note=DETAILS)
        self.cal.put_simple("list", {"id": "inbox", "agent": "write"}, "you")  # also in a list where agents may write

        def propose_edit(fields):
            return self.agent_changes("Gift", [{"do": "edit", "owner": f"item:{key}", "set": fields}])

        self.assertIn("only added to", propose_edit({"note": "empty"})["error"])
        answer = propose_edit({"add_to_note": "2026: a book"})
        self.assertEqual(self.cal.item(key)["note"], DETAILS)
        propose.answer(self.cal, answer["proposal"], "all", [], "you")
        self.assertEqual(self.cal.item(key)["note"], DETAILS + "\n2026: a book")

    def test_an_agent_proposes_a_special_day(self):
        birthday = {
            "title": "Bea's birthday",
            "kind": "special",
            "special": {"type": "birthday", "month": 1, "day": 9, "year": 1990},
        }
        trip = {"title": "Trip", "kind": "special", "start": "2027-02-01", "special": {"type": "countdown"}}
        answer = self.agent_changes("New", [{"do": "add", "item": birthday}, {"do": "add", "item": trip}])
        self.assertEqual([x["start"] for x in answer["lines"]], ["2027-01-09", "2027-02-01"])
        self.assertEqual(self.next(), [])
        propose.answer(self.cal, answer["proposal"], "all", [], "you")
        self.assertEqual(self.next(), [("Bea's birthday", "2027-01-09", 37), ("Trip", "2027-02-01", None)])
        found = json.loads(tools.call(self.cal, "calendar_tasks", {"kind": "special"}, "agent:helper"))["tasks"]
        self.assertEqual([t["title"] for t in found], ["Bea's birthday", "Trip"])
        moved = self.agent_changes(
            "Later",
            [
                {"do": "edit", "owner": found[1]["owner"], "set": {"special": {"start": "2027-02-03"}}},
                {"do": "place", "owner": found[0]["owner"], "start": "2027-01-09T10:00"},
            ],
        )
        self.assertEqual(len(moved["refused"]), 1)
        propose.answer(self.cal, moved["proposal"], "all", [], "you")
        self.assertEqual(self.next()[1], ("Trip", "2027-02-03", None))


class Files(Special):
    ICS = "\r\n".join(
        [
            "BEGIN:VCALENDAR",
            "X-WR-CALNAME:Family",
            "BEGIN:VEVENT",
            "UID:1",
            "SUMMARY:Ada",
            "CATEGORIES:PERSONAL,BIRTHDAY",
            "DTSTART;VALUE=DATE:19970104",
            "RRULE:FREQ=YEARLY",
            "END:VEVENT",
            "BEGIN:VEVENT",
            "UID:2",
            "SUMMARY:Birthday of Bea",
            "DTSTART;VALUE=DATE:20270109",
            "END:VEVENT",
            "BEGIN:VEVENT",
            "UID:3",
            "SUMMARY:Choir",
            "DTSTART;TZID=Europe/Lisbon:20261207T193700",
            "DTEND;TZID=Europe/Lisbon:20261207T210000",
            "RRULE:FREQ=WEEKLY",
            "EXDATE;TZID=Europe/Lisbon:20261228T193700",
            "END:VEVENT",
            "BEGIN:VEVENT",
            "UID:3",
            "SUMMARY:Choir in the park",
            "RECURRENCE-ID;TZID=Europe/Lisbon:20270104T193700",
            "DTSTART;TZID=Europe/Lisbon:20270105T180000",
            "DTEND;TZID=Europe/Lisbon:20270105T190000",
            "END:VEVENT",
            "END:VCALENDAR",
        ]
    )

    def test_a_calendar_file(self):
        found = importer.run(self.cal, self.ICS, "you")
        self.assertEqual(found["added"], 3)
        self.assertIn("no clear year", found["problems"][0])
        # The words "Birthday of Bea" in a title do not make a special day.
        self.assertEqual(self.next(), [("Ada", "2027-01-04", None)])
        self.assertEqual(
            [b[:2] for b in self.blocks("2026-12-21", "2027-01-12") if "Choir" in b[0]],
            [("Choir", "2026-12-21T21:37"), ("Choir in the park", "2027-01-05T20:00"), ("Choir", "2027-01-11T21:37")],
        )
        self.assertEqual(importer.run(self.cal, self.ICS, "you")["added"], 0)

    def test_our_own_feed_says_what_it_is(self):
        self.day(special={"year": 1997})
        text = ics.feed(self.cal).decode()
        self.assertIn("CATEGORIES:BIRTHDAY", text)

    def test_the_column_kind(self):
        text = (
            "Folder Name,List Name,Title,Kind,Start Date,Is All Day,Timezone,taskId\n"
            ",Family,Ada,BIRTHDAY,2027-01-03T22:00:00+0000,true,Europe/Athens,9\n"
            ",Family,Birthday of Bea,TEXT,2027-01-03T22:00:00+0000,true,Europe/Athens,10\n"
        )
        importer.run(self.cal, text, "you")
        self.assertEqual(self.next(), [("Ada", "2027-01-04", None)])

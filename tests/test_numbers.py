"""The page "Numbers": weeks without a pattern show no card, and the cards, the buttons and the look back do what they
say."""

import json
import os
import random
import unittest
from datetime import date, timedelta
from statistics import mean

from core import api, clock, importer, numbers, planner, propose, sample
from core.clock import Wrong
from core.numbers.behind import rows_behind
from core.numbers.buttons import press
from core.numbers.facts import Facts
from core.numbers.findings import findings
from core.numbers.look_back import LOOK_BACK, look_back
from core.numbers.proof import Case as ProofCase
from core.numbers.proof import chance, is_clear

from .base import WED
from .weeks import DAYS, TODAY, Weeks, dice_weeks


class Honest(Weeks):
    def test_a_big_difference_that_chance_can_give(self):
        many, few = (1, 0, 1, 1, 0, 1, 1, 0), (0, 1, 0, 0, 1, 0, 0, 1)
        self.assertGreater(chance((many, few)), 0.05)
        cases, others = (
            [ProofCase(str(day), value) for day, value in zip(DAYS, values, strict=False)] for values in (many, few)
        )
        self.assertFalse(is_clear(cases, others, mean, shares=True))

    def test_the_chance_of_ranks(self):
        self.assertLess(chance((range(20), range(30, 50))), 1e-6)
        self.assertEqual(chance(([3] * 9, [3] * 9)), 1)
        self.assertGreater(chance(([1, 2, 3, 4, 5, 6, 7, 9], [1, 2, 3, 4, 5, 6, 8, 9])), 0.5)

    def test_random_weeks_have_almost_no_pattern(self):
        """Each person has 12 weeks made by dice. NUMBERS_PEOPLE=200 prints the rate."""
        people = int(os.environ.get("NUMBERS_PEOPLE", "40"))
        patterns = []
        for seed in range(people):
            dice_weeks(self, random.Random(seed), 12)
            patterns += [finding["rule"] for finding in self.found() if finding["rule"] not in ("pushed", "oldest")]
            self.empty_the_calendar()
        if people > 100:
            print(f"\n{people} people, patterns: {len(patterns)}: {sorted(patterns)}")
        self.assertLessEqual(len(patterns), people * 0.1)

    def empty_the_calendar(self):
        with self.cal.store.open() as db:
            for table in ("item", "occ", "focus", "place_day", "habit", "place", "change"):
                db.execute(f"DELETE FROM {table}")
            db.execute("DELETE FROM list WHERE id != 'inbox'")

    def test_one_dramatic_day_does_not_decide(self):
        for number, day in enumerate(DAYS[:40]):
            self.focus(day, "09:00" if number % 2 else "15:00", 600 if number == 1 else 40)
        self.none("long")


class WithPatterns(Weeks):
    """A calendar where many rules find something."""

    def patterns(self):
        work = self.add_list()
        for day in DAYS[:60]:
            self.task(day, "09:00", plan=30, real=50, late=20, where=work)
        self.runs(lambda number: True, lambda number: number % 6 == 1)
        for number in range(3):
            born = TODAY - timedelta(days=50 + number)
            self.task(TODAY, title=f"Old {number}", timed=False, done=False, born=born)
        self.save()

    def cards(self):
        return [card["id"] for card in numbers.page(self.cal)["cards"]]

    def hide(self, card, **more):
        numbers.call(self.cal, "POST", "hide", {}, {"id": card, **more}, "you")

    def hidden(self):
        self.cards()  # it forgets the ones that are over
        with self.cal.store.open() as db:
            row = db.execute("SELECT value FROM setting WHERE key = 'numbers'").fetchone()
        return json.loads(row["value"]).get("hidden") or {}

    def answer(self, proposal, **lines):
        return api.call(self.cal, "POST", f"/proposals/{proposal['id']}", body=lines)

    def names_that_ask(self):
        return [finding["id"] for finding in self.found() if finding["act"]["asks"]]


class Cards(WithPatterns):
    def test_the_same_three_cards_all_day_and_others_on_the_next_day(self):
        self.patterns()
        found = [finding["id"] for finding in self.found()]
        self.assertGreaterEqual(len(found), 5, found)
        first = self.cards()
        self.assertEqual(len(first), 3)
        self.at("2026-12-23T21:00")
        self.assertEqual(self.cards(), first)
        self.at("2026-12-24T08:00")
        second = self.cards()
        self.assertTrue(set(second) - set(first))
        self.assertGreaterEqual(len(set(first + second)), min(5, len(found)))

    def test_a_hidden_card_leaves_the_others_where_they_are(self):
        self.patterns()
        first = self.cards()
        self.hide(first[0])
        self.assertNotIn(first[0], self.cards())
        self.assertEqual(self.cards()[:2], first[1:])
        self.hide(first[0], on=False)
        self.assertEqual(self.hidden(), {})

    def test_a_hidden_card_stays_away_for_four_weeks(self):
        self.patterns()
        old = self.found("oldest")[0]["id"]
        self.hide(old)
        days_with_the_card = []
        for number in range(1, 29):
            self.at(f"{TODAY + timedelta(days=number)}T10:00")
            if old in self.cards():
                days_with_the_card.append(number)
        self.assertEqual(days_with_the_card, [28])

    def test_what_the_page_remembers_is_not_a_change_of_the_calendar(self):
        self.patterns()
        before = self.cal.store.changes(1)
        self.hide(self.cards()[0])
        self.assertEqual(self.cal.store.changes(1), before)
        self.assertNotIn("numbers", self.cal.settings())

    def test_a_refused_proposal_takes_its_card_away_for_four_weeks(self):
        self.patterns()
        names = self.names_that_ask()
        self.assertGreater(len(names), 1)
        for number, name in enumerate(names):
            proposal = press(self.cal, name, "you")["proposal"]
            self.assertTrue(proposal["lines"], name)
            if number % 2:
                self.refuse_line_by_line(proposal, name)
            else:
                self.answer(proposal, no="all")
            self.assertIn(name, self.hidden())
            self.assertNotIn(name, self.cards())
        self.at("2027-01-19T12:00")
        self.assertIn(names[-1], self.hidden())
        self.at("2027-01-20T12:00")
        self.assertNotIn(names[-1], self.hidden())

    def refuse_line_by_line(self, proposal, name):
        for line in proposal["lines"]:
            self.assertNotIn(name, self.hidden())
            self.answer(proposal, no=[line["id"]])

    def test_a_card_stays_when_you_took_one_line_of_its_proposal(self):
        self.patterns()
        name = next(
            name for name in self.names_that_ask() if len(press(self.cal, name, "you")["proposal"]["lines"]) > 1
        )
        press(self.cal, name, "you")
        proposal = press(self.cal, name, "you")["proposal"]
        self.assertEqual(self.hidden(), {}, "a new proposal takes the place of the last one, nobody refused it")
        first, *others = [line["id"] for line in proposal["lines"]]
        self.answer(proposal, yes=[first], no=others)
        self.assertEqual(self.hidden(), {})

    def test_a_card_stays_when_your_yes_was_not_possible(self):
        self.patterns()
        proposals = (press(self.cal, name, "you")["proposal"] for name in self.names_that_ask())
        proposal = next(one for one in proposals if self.places_a_task(one))
        line, *others = proposal["lines"]
        task = line["owner"].removeprefix("item:")
        self.cal.change(task, {"start": "2026-12-30T11:00", "all_day": False}, "you")
        answer = self.answer(proposal, yes=[line["id"]], no=[other["id"] for other in others])
        self.assertEqual((len(answer["failed"]), self.hidden()), (1, {}))

    def places_a_task(self, proposal):
        first = proposal["lines"][0]
        return first["do"] == "place" and first["owner"].startswith("item:")

    def test_a_refused_plan_that_is_not_from_a_card_hides_nothing(self):
        self.patterns()
        plan = api.call(self.cal, "POST", "/plan", body={"from": "2026-12-24", "to": "2026-12-28"})["proposal"]
        self.answer(plan, no="all")
        self.assertEqual(self.hidden(), {})

    def test_refused_after_a_talk_about_it(self):
        self.patterns()
        name = self.names_that_ask()[0]
        proposal = press(self.cal, name, "you")["proposal"]
        talk = f"proposal:{proposal['id']}"
        line = proposal["lines"][:1]
        propose.discuss(self.cal, proposal["id"], talk)
        scope = propose.replace(self.cal, talk, line, "agent:default")
        self.assertEqual(self.hidden(), {})
        new = propose.store(self.cal, "talk", "agent:default", "Another way", line, scope=scope)
        self.answer(new, no="all")
        self.assertIn(name, self.hidden())


class Buttons(WithPatterns):
    def test_each_button_gives_a_proposal_or_one_change(self):
        self.patterns()
        for finding in self.found():
            if finding["act"]["do"] != "use":
                continue
            answer = press(self.cal, finding["id"], "you")
            self.assertTrue(answer.get("proposal") or answer.get("said"), finding["id"])
            for line in (answer.get("proposal") or {"lines": []})["lines"]:
                self.assertGreaterEqual(line["start"], WED, finding["id"])
        waiting = api.call(self.cal, "GET", "/proposals")["proposals"]
        self.assertLessEqual(len(waiting), 1, "a new one takes the place of the last one")

    def test_a_finding_that_is_gone(self):
        with self.assertRaises(Wrong):
            press(self.cal, "hours", "you")

    def test_an_hour_for_one_task(self):
        key = self.add("Sort the photos", minutes=40)
        proposal = api.call(self.cal, "POST", "/numbers/time", body={"id": key})["proposal"]
        self.assertEqual([line["owner"] for line in proposal["lines"]], [f"item:{key}"])
        with self.assertRaises(Wrong):
            api.call(self.cal, "POST", "/numbers/time", body={"id": "nothing"})


class Page(Weeks):
    def test_an_empty_calendar(self):
        page = numbers.page(self.cal)
        self.assertEqual((page["cards"], page["found"], page["since"]), ([], 0, None))
        self.assertEqual((page["year"], page["hours"], page["where"]["sums"]), ([], [], {}))
        self.assertEqual((page["day"]["all"], page["look_back"]["new"]), (0, False))
        self.assertGreaterEqual(len(page["later"]), 3)
        json.dumps(page)

    def test_today(self):
        place, work = self.place("Studio"), self.add_list()
        self.cal.set_places(["2026-12-23"], [["00:00", place]], "you")
        first = self.add("First", "2026-12-23T08:30", list_id=work)
        running = self.add("Now", "2026-12-23T09:45")
        self.add("Later", "2026-12-23T16:00")
        self.cal.set_state(first, "done", "you")
        self.cal.focus_add({"owner": f"item:{first}", "start": "2026-12-23T08:35", "end": "2026-12-23T09:05"}, "you")
        day = numbers.page(self.cal)["day"]
        self.assertEqual((day["done"], day["all"], day["focus"]), (1, 3, 30))
        self.assertEqual((day["doing"]["title"], day["next"]["title"]), ("Now", "Later"))
        self.assertEqual(day["focused"][0]["color"], "teal")
        self.assertEqual(day["doing"]["owner"], f"item:{running}")

    def test_the_usual_range(self):
        monday = date(2026, 12, 21)
        for day in clock.days(TODAY - timedelta(days=65), monday):
            self.focus(day, "09:00", 60)
        self.focus(monday, "09:00", 90)
        self.save()
        usual = numbers.page(self.cal)["usual"]["focus"]
        self.assertEqual(usual["now"], 90)
        # Monday to Wednesday at 10:00: three rounds in each week.
        self.assertEqual((usual["low"], usual["high"], len(usual["weeks"])), (180, 180, 8))

    def behind(self, **query):
        return rows_behind(Facts(self.cal), query)["total"]

    def test_behind_an_hour_of_the_week_stands_the_same_sum(self):
        dice_weeks(self, random.Random(8), 12)
        self.save()
        page = numbers.page(self.cal)
        period = {"from": page["hours_from"], "to": str(TODAY + timedelta(days=5))}
        for side, measure in enumerate(("focus", "tasks", "habits")):
            sums = {}
            for weekday, hour, _group, *amounts in page["hours"]:
                sums[weekday, hour] = sums.get((weekday, hour), 0) + amounts[side]
            for (weekday, hour), total in list(sums.items())[:12]:
                self.assertEqual(self.behind(measure=measure, **period, weekday=weekday, hour=hour), total)

    def test_behind_a_week_stands_the_same_sum(self):
        dice_weeks(self, random.Random(8), 12)
        self.save()
        where = numbers.page(self.cal)["where"]
        week = date.fromisoformat(where["weeks"][5])
        period = {"from": str(week), "to": str(week + timedelta(days=7))}
        for group, weeks in where["sums"].items():
            planned, real = weeks[5]
            self.assertEqual(self.behind(measure="planned", **period, of=group), planned, group)
            self.assertEqual(self.behind(measure="real", **period, of=group), real, group)

    def test_strange_questions(self):
        for query in (
            {},
            {"measure": "sleep", "from": "2026-12-01", "to": "2026-12-02"},
            {"measure": "focus", "from": "x", "to": "2026-12-02"},
            {"measure": "real", "from": "2020-01-01", "to": "2026-12-02"},
            {"measure": "focus", "from": "2026-12-01", "to": "2026-12-02", "hour": "x"},
        ):
            with self.assertRaises(ValueError):
                api.call(self.cal, "GET", "/numbers/behind", query)
        with self.assertRaises(LookupError):
            api.call(self.cal, "GET", "/numbers/nothing")
        with self.assertRaises(Wrong):
            look_back(Facts(self.cal), "2020-01-01")

    def test_the_sample_has_things_to_show(self):
        self.at("2026-12-24T10:20")
        sample.fill(self.cal)
        rules = {finding["rule"] for finding in findings(Facts(self.cal))}
        self.assertGreaterEqual(len(rules), 8, rules)


class LengthOfAList(Weeks):
    """The usual length of a list, at each place that needs a length."""

    def setUp(self):
        super().setUp()
        self.work = self.add_list()
        self.cal.set_settings({"lengths": {self.work: 50}}, "you")

    def minutes(self, block):
        return (clock.to_wall(block["end"]) - clock.to_wall(block["start"])).seconds // 60

    def test_a_new_task_with_an_hour(self):
        typed = self.add("Typed", "2026-12-24T14:37", list_id=self.work)
        self.assertEqual(self.minutes(self.cal.item(typed)), 50)
        elsewhere = self.add("Elsewhere", "2026-12-24T16:00")
        self.assertEqual(self.minutes(self.cal.item(elsewhere)), 30)

    def test_a_task_that_gets_its_hour_later(self):
        key = self.add("No length", list_id=self.work)
        plan = planner.plan(self.cal, "2026-12-24", "2026-12-25", habits=False, ids=[key])
        self.assertEqual(self.minutes(plan["lines"][0]), 50)
        self.cal.change(key, {"start": "2026-12-25T09:00", "all_day": False}, "you")  # pulled to an hour
        self.assertEqual(self.minutes(self.cal.item(key)), 50)

    def test_a_task_that_an_agent_places(self):
        key = self.add("An agent places it", "2026-12-24", list_id=self.work)
        wish = {"do": "place", "owner": f"item:{key}", "start": "2026-12-26T10:00", "why": "Free"}
        self.assertEqual(self.minutes(propose.check(self.cal, wish)), 50)

    def test_an_imported_task(self):
        table = b"List Name,Title,Start Date,Is All Day,Status\r\nWork,Imported,2026-12-27T08:00:00+0000,false,0\r\n"
        importer.run(self.cal, table, "you")
        imported = next(task for task in self.cal.tasks() if task["title"] == "Imported")
        self.assertEqual(self.minutes(imported), 50)

    def test_strange_lengths(self):
        for lengths in ([], "x", {"inbox": 0}, {"inbox": "10"}):
            with self.assertRaises(Wrong):
                self.cal.set_settings({"lengths": lengths}, "you")


class LookBack(Weeks):
    def test_an_empty_calendar(self):
        week = look_back(Facts(self.cal))
        self.assertEqual((week["tasks"], week["habits"], week["time"]), (0, 0, []))
        self.assertEqual((week["best"], week["went_on"], week["wrote"]), (None, [], None))

    def test_a_week(self):
        work = self.add_list()
        for day in clock.days(date(2026, 12, 14), date(2026, 12, 21)):
            self.task(day, "10:00", real=30, where=work)
        self.focus("2026-12-16", "14:00", 40, round_="long")
        self.focus("2026-12-16", "14:50", 35, round_="long")
        self.task("2026-12-18", title="Not done", done=False)
        self.save()
        week = look_back(Facts(self.cal))
        self.assertEqual((week["week"], week["newer"]), ("2026-12-14", "2026-12-21"))
        self.assertEqual((week["tasks"], [day["done"] for day in week["days"]]), (7, [1] * 7))
        self.assertEqual(week["best"]["minutes"], 75)
        minutes = {group["name"]: group["minutes"] for group in week["time"]}
        self.assertEqual(minutes, {"Work": 210, "Something else": 75})
        self.assertEqual([row["title"] for row in week["went_on"]], ["Not done"])

    def test_the_last_answer_comes_back(self):
        self.at("2026-12-20T18:00")
        self.cal.add({"title": "Write one text a day", "kind": "note", "tags": [LOOK_BACK]}, "you")
        with self.cal.store.open() as db:
            db.execute("UPDATE item SET created_at = '2026-12-13T16:00:00Z'")
        wrote = look_back(Facts(self.cal), "2026-12-14")["wrote"]
        self.assertEqual((wrote["text"], wrote["day"]), ("Write one text a day", "2026-12-13"))

    def next_week(self):
        """The week that the page offers, and is it new?"""
        offer = numbers.page(self.cal)["look_back"]
        return offer["week"], offer["new"]

    def test_when_the_week_is_ready(self):
        for day in DAYS[-14:]:
            self.task(day)
        self.save()
        for day, week, is_new in (
            ("2026-12-19", "2026-12-07", False),
            ("2026-12-20", "2026-12-14", True),
            ("2026-12-21", "2026-12-14", True),
            ("2026-12-22", "2026-12-14", False),
        ):
            self.at(f"{day}T18:00")
            self.assertEqual(self.next_week(), (week, is_new), day)
        self.at("2026-12-21T19:00")
        numbers.call(self.cal, "POST", "seen", {}, {"week": "2026-12-14"}, "you")
        self.assertEqual(self.next_week(), ("2026-12-14", False))


if __name__ == "__main__":
    unittest.main()

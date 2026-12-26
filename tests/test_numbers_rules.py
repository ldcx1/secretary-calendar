"""The rules of the page "Numbers". Each one has a case that must show, one with too little data and one without a
difference."""

import unittest
from datetime import timedelta

from core import api, numbers
from core.clock import Wrong
from core.numbers.buttons import press
from core.numbers.facts import Facts, part_of_day
from core.numbers.findings import findings
from core.numbers.rules_days import full_days

from .base import WED
from .weeks import DAYS, TODAY, Weeks


def is_weekend(day):
    return day.weekday() >= 5


class RulesOfFocus(Weeks):
    # Your best hours
    def test_hours(self):
        for number, day in enumerate(DAYS[:60]):
            self.focus(day, "09:00", 60)
            if number % 3 == 0:
                self.focus(day, "16:00", 40)
        finding = self.one("hours")
        self.assertRegex(finding["title"], "^Most of your focus is between 0[789]:00 and 1[012]:00.$")
        self.assertEqual(finding["from"], "80 focus rounds")

    def test_the_button_of_hours_when_the_main_task_is_gone_for_good(self):
        task = self.add("Draw the map")
        for number, day in enumerate(DAYS[:60]):
            self.focus(day, "09:00", 60, f"item:{task}")
            if number % 3 == 0:
                self.focus(day, "16:00", 40)
        self.assertEqual(self.titles_of_the_kept_hours(), {"Focus: Draw the map"})
        self.cal.remove(task, "you")
        self.cal.empty_bin("you")
        self.assertEqual(self.titles_of_the_kept_hours(), {"Focus"})

    def titles_of_the_kept_hours(self):
        lines = press(self.cal, self.one("hours")["id"], "you")["proposal"]["lines"]
        return {line["item"]["title"] for line in lines}

    def test_hours_with_little(self):
        for day in DAYS[-15:]:
            self.focus(day, "09:00", 60)
        self.none("hours")
        later = [(want["rule"], want["have"], want["need"]) for want in numbers.page(self.cal)["later"]]
        self.assertIn(("hours", 15, 16), later)

    def test_hours_that_are_all_the_same(self):
        for number, day in enumerate(DAYS):
            self.focus(day, f"{8 + number * 5 % 14:02}:00", 50)
        self.none("hours")

    def test_hours_only_in_one_half_of_the_time(self):
        for number, day in enumerate(DAYS):
            self.focus(day, "09:00" if number < 42 else f"{12 + number * 3 % 10:02}:00", 60)
        self.none("hours")

    # How long a round is
    def test_long(self):
        for number, day in enumerate(DAYS[:40]):
            if number % 2:
                self.focus(day, "09:00", 55 + number % 5)
            else:
                self.focus(day, "15:00", 25 + number % 5)
        title = self.one("long")["title"]
        self.assertIn("In the morning you stay with one thing for 57 min. At other times, for 27 min.", title)

    def test_the_button_of_long_takes_the_longest_task_that_waits(self):
        self.add("Call the bank", minutes=15)
        report = self.add("Write the report", minutes=90)
        for number, day in enumerate(DAYS[:40]):
            self.focus(day, "09:00" if number % 2 else "15:00", 55 if number % 2 else 25)
        (line,) = press(self.cal, self.one("long")["id"], "you")["proposal"]["lines"]
        self.assertEqual((line["owner"], part_of_day(line["start"])), (f"item:{report}", "morning"))

    def test_long_with_little(self):
        for number, day in enumerate(DAYS[:40]):
            if number % 6 == 0:  # seven mornings
                self.focus(day, "09:00", 60)
            else:
                self.focus(day, "15:00", 25)
        self.none("long")

    def test_long_the_same(self):
        for number, day in enumerate(DAYS[:40]):
            self.focus(day, "09:00" if number % 2 else "15:00", 40 + number % 7)
        self.none("long")

    def test_long_rounds_that_are_only_another_habit(self):
        write, read = self.habit("Write"), self.habit("Read")
        for day in DAYS:
            self.focus(day, "09:00", 70, f"habit:{write}")
            self.focus(day, "15:00", 20, f"habit:{read}")
        self.none("long")

    # The last four weeks
    def test_lately(self):
        for number, day in enumerate(DAYS):
            self.focus(day, "10:00", (60 if number >= 56 else 25) + number % 4)
        self.assertEqual(
            self.one("lately")["title"],
            "More focus in the last four weeks: 7 h 11 min a week. Before, 3 h 6 min.",
        )

    def test_lately_with_little(self):
        for number, day in enumerate(DAYS[-49:]):
            self.focus(day, "10:00", 60 if number >= 21 else 20)
        self.none("lately")
        facts = Facts(self.cal)
        findings(facts)
        self.assertIn("lately", [want["rule"] for want in facts.wants])

    def test_lately_the_same(self):
        for number, day in enumerate(DAYS):
            self.focus(day, "10:00", 30 + number * 7 % 40)
        self.none("lately")


class RulesOfThePlan(Weeks):
    # The real length of a task
    def test_real(self):
        work = self.add_list()
        for number, day in enumerate(DAYS[:12]):
            self.task(day, plan=30, real=46 + number % 5, where=work)
        finding = self.one("real")
        self.assertEqual(finding["title"], "For a task of Work you plan 30 min. The focus timer says 48 min.")
        self.assertEqual((finding["from"], finding["color"]), ("12 tasks", "teal"))

    def test_the_button_of_real_gives_new_tasks_the_length(self):
        work = self.add_list()
        for number, day in enumerate(DAYS[:12]):
            self.task(day, plan=30, real=46 + number % 5, where=work)
        with self.cal.store.open():
            answer = press(self.cal, self.one("real")["id"], "you")
        self.assertEqual(answer["said"], "A new task of Work has 50 min")
        self.assertEqual(self.found("real"), [])  # it does not come again: you took the length

        same_list = self.add("The next one", "2026-12-24T10:00", list_id=work)
        self.assertEqual(self.cal.item(same_list)["end"], "2026-12-24T10:50")
        other_list = self.add("Another list", "2026-12-24T12:00")
        self.assertEqual(self.cal.item(other_list)["end"], "2026-12-24T12:30")

        self.cal.store.undo(answer["change"], "you")
        self.assertEqual(self.cal.settings()["lengths"], {})

    def test_real_with_little(self):
        for day in DAYS[:7]:
            self.task(day, plan=30, real=50)
        self.none("real")

    def test_real_as_planned(self):
        for number, day in enumerate(DAYS[:20]):
            self.task(day, plan=30, real=27 + number % 8)
        self.none("real")

    def test_real_when_only_some_are_longer(self):
        for number, day in enumerate(DAYS[:20]):
            self.task(day, plan=30, real=20 if number % 2 else 60)
        self.none("real")

    # Late starts
    def test_late(self):
        for number, day in enumerate(DAYS[:12]):
            self.task(day, real=30, late=15 + number % 9)
        self.assertIn("You start about 18 min after the planned time.", self.one("late")["title"])
        press(self.cal, "late", "you")
        self.assertEqual(self.cal.settings()["gap"], 15)
        self.assertEqual(self.one("late")["act"]["do"], "behind")  # the gap is there already
        with self.assertRaisesRegex(Wrong, "not in the numbers any more"):
            press(self.cal, "late", "you")

    def test_late_with_little(self):
        for day in DAYS[:7]:
            self.task(day, real=30, late=20)
        self.none("late")

    def test_late_not(self):
        for number, day in enumerate(DAYS[:30]):
            self.task(day, real=30, late=(-12, 14, 2)[number % 3])
        self.none("late")


class RuleOfHabits(Weeks):
    def test_habit(self):
        self.runs(lambda number: number != 4, lambda number: number % 6 == 1)
        finding = self.one("habit")
        self.assertEqual(finding["title"], "Run: 11 of 12 in the morning, 2 of 12 in the evening.")
        self.assertEqual((finding["from"], finding["act"]["text"]), ("24 days", "Move it to the morning"))

    def test_the_button_only_proposes_the_mornings(self):
        self.runs(lambda number: number != 4, lambda number: number % 6 == 1)
        proposal = press(self.cal, self.one("habit")["id"], "you")["proposal"]
        self.assertTrue(proposal["lines"])
        self.assertEqual({part_of_day(line["start"]) for line in proposal["lines"]}, {"morning"})
        self.assertEqual(self.blocks("2026-12-23", "2026-12-31", "Run"), [])
        waiting = api.call(self.cal, "GET", "/proposals")["proposals"]
        self.assertEqual([one["id"] for one in waiting], [proposal["id"]])

    def test_a_habit_that_works_at_a_place_goes_there(self):
        studio, home = self.place("Studio"), self.place("Home", "blue")
        run = self.habit(since=str(DAYS[0]), goal={"kind": "times", "n": 7})
        for number, day in enumerate(DAYS[-48:]):
            is_at_studio = number % 2 == 0
            self.at_place(day, ["00:00", studio if is_at_studio else home])
            self.day_of_habit(run, day, "18:00", is_at_studio or number % 6 == 1)
        for ahead in range(9):
            self.at_place(TODAY + timedelta(days=ahead), ["00:00", studio if ahead == 3 else home])
        finding = self.one("habit")
        self.assertEqual(finding["act"]["text"], "Plan it at Studio")
        lines = press(self.cal, finding["id"], "you")["proposal"]["lines"]
        self.assertEqual({line["start"][:10] for line in lines}, {"2026-12-26"})

    def test_habit_with_little(self):
        self.runs(lambda number: True, lambda number: False, each=7)
        self.none("habit")

    def test_habit_the_same(self):
        self.runs(lambda number: number % 3 != 0, lambda number: number % 3 != 1)
        self.none("habit")

    def test_habit_only_in_the_older_half(self):
        self.runs(lambda number: True, lambda number: number > 5)
        self.none("habit")

    def test_mornings_only_on_the_weekend(self):
        run = self.habit(since=str(DAYS[0]), goal={"kind": "times", "n": 7})
        for number, day in enumerate(DAYS):
            if is_weekend(day):
                self.day_of_habit(run, day, "09:00", True)
            elif day.weekday() in (1, 3):
                self.day_of_habit(run, day, "19:00", number % 5 == 0)
        self.none("habit")


class RulesOfDays(Weeks):
    def tasks(self, day, number, **more):
        """Tasks from 09:00 on, one each hour."""
        for hour in range(9, 9 + number):
            self.task(day, f"{hour:02}:00", **more)

    def hours_of_plan(self, day, planned, done):
        """`planned` tasks of one hour. The first ones are done."""
        for number in range(planned):
            self.task(day, f"{9 + number:02}:00", plan=60, done=number < done)

    # Places
    def days_at_places(self, at_studio, at_home, days=DAYS):
        """Each third day is at the studio. at_studio(n), at_home(n): how many tasks are done on day n."""
        studio, home = self.place("Studio"), self.place("Home", "blue")
        for number, day in enumerate(days):
            if number % 3 == 0:
                self.at_place(day, ["00:00", studio])
                self.tasks(day, at_studio(number))
            else:
                self.at_place(day, ["00:00", home])
                self.tasks(day, at_home(number))

    def test_place(self):
        self.days_at_places(lambda number: 4, lambda number: 1 + number % 2)
        self.assertEqual(self.one("place")["title"], "On a day at Studio you finish 4 tasks. On other days, 1.5.")

    def test_the_button_of_place_takes_the_next_day_there(self):
        self.days_at_places(lambda number: 4, lambda number: 1 + number % 2)
        report = self.add("Write the report", minutes=60, priority=5)
        finding = self.one("place")
        self.assertEqual(press(self.cal, finding["id"], "you")["said"], "No day at this place in the next three weeks.")
        self.cal.set_places(["2026-12-29"], [["00:00", finding["use"]["at"]]], "you")
        (line,) = press(self.cal, finding["id"], "you")["proposal"]["lines"]
        self.assertEqual((line["owner"], line["start"][:10]), (f"item:{report}", "2026-12-29"))

    def test_place_with_little(self):
        self.days_at_places(lambda number: 4, lambda number: 1, DAYS[-21:])
        self.none("place")

    def test_place_the_same(self):
        self.days_at_places(lambda number: 1 + number // 3 % 3, lambda number: 1 + number // 3 % 3)
        self.none("place")

    def test_a_place_only_for_days_of_work(self):
        office, home = self.place("Office"), self.place("Home", "blue")
        for day in DAYS:
            self.at_place(day, ["00:00", home if day.weekday() > 3 else office])
            self.tasks(day, 0 if is_weekend(day) else 4)
        self.none("place")  # on Friday, at home, it is as much as at the office

    # Days of the week
    def test_weekday(self):
        for day in DAYS:
            self.tasks(day, 5 if day.weekday() == 1 else 1 + day.day % 3)
        self.assertIn("On a Tuesday you finish 5 tasks.", self.one("weekday")["title"])

    def test_the_button_of_weekday_takes_the_two_most_important_tasks(self):
        for day in DAYS:
            self.tasks(day, 5 if day.weekday() == 1 else 1 + day.day % 3)
        self.add("Sort the photos", minutes=30)
        wanted = [self.add(title, minutes=30, priority=5) for title in ("Write the report", "Call the bank")]
        lines = press(self.cal, self.one("weekday")["id"], "you")["proposal"]["lines"]
        self.assertEqual({line["owner"] for line in lines}, {f"item:{key}" for key in wanted})
        self.assertEqual({line["start"][:10] for line in lines}, {"2026-12-29"})  # the next Tuesday

    def test_weekday_with_little(self):
        for day in DAYS[-48:]:
            self.tasks(day, 5 if day.weekday() == 1 else 1)
        self.none("weekday")

    def test_weekday_the_same(self):
        for day in DAYS:
            self.tasks(day, 1 + day.toordinal() % 4)
        self.none("weekday")

    def test_a_strong_day_is_compared_with_days_of_the_same_kind(self):
        for day in DAYS:
            self.tasks(day, 0 if is_weekend(day) else 4)
        self.none("weekday")

    # Days that are too full
    def full_and_light_days(self, days, done_when_full):
        for number, day in enumerate(days):
            if number % 2:
                self.hours_of_plan(day, 6, done_when_full)
            else:
                self.hours_of_plan(day, 2, 2)

    def test_full(self):
        self.full_and_light_days(DAYS[-40:], 3)
        self.assertIn("you finish 50 %. On lighter days, 100 %.", self.one("full")["title"])

    def test_full_with_little(self):
        self.full_and_light_days(DAYS[-14:], 3)
        self.none("full")

    def test_full_the_same(self):
        self.full_and_light_days(DAYS[-40:], 6)
        self.none("full")

    def test_full_without_the_frames(self):
        self.full_and_light_days(DAYS[-40:], 3)
        title = self.one("full")["title"]
        job = {
            "name": "Job",
            "minutes": 450,
            "time": "09:00",
            "since": str(DAYS[-40]),
            "goal": {"kind": "days", "days": list(range(7))},
        }
        self.cal.put_habit(job, "you")
        with_the_job = full_days(Facts(self.cal))
        self.assertNotEqual([finding["title"] for finding in with_the_job], [title], "the test shows nothing")

        facts = Facts(self.cal)
        for block in facts.blocks:
            block["frame"] = block["kind"] == "habit"
        self.assertEqual([finding["title"] for finding in full_days(facts)], [title])

    # A difference that comes only from the kind of day is not shown
    def test_full_days_of_work_and_empty_weekends(self):
        for day in DAYS:
            if is_weekend(day):
                self.hours_of_plan(day, 1, 1)
            else:
                self.hours_of_plan(day, 6, 3)
        self.none("full")

    def test_full_days_at_the_office_and_light_ones_at_home(self):
        office, home = self.place("Office"), self.place("Home", "blue")
        for number, day in enumerate(DAYS):
            self.at_place(day, ["00:00", office if number % 2 else home])
        self.full_and_light_days(DAYS, 3)
        self.none("full")


class RulesOfWaiting(Weeks):
    # A task with a day, and one without
    def test_wait(self):
        for number, day in enumerate(DAYS[-20:]):
            self.task(day, born=day - timedelta(days=1 + number % 3))
            self.task(day, born=day - timedelta(days=14 + number % 9), timed=False)
        self.assertEqual(
            self.one("wait")["title"], "A task with a day is done after 2 days. One without a day, after 18 days."
        )

    def test_the_button_of_wait_needs_a_task_that_waits(self):
        for day in DAYS[-20:]:
            self.task(day, born=day)
            self.task(day, born=day - timedelta(days=14), timed=False)
        self.assertEqual(self.one("wait")["act"]["do"], "behind")
        with self.assertRaisesRegex(Wrong, "not in the numbers any more"):
            press(self.cal, "wait", "you")

    def test_wait_with_little(self):
        for day in DAYS[-7:]:
            self.task(day, born=day)
            self.task(day, born=day - timedelta(days=20), timed=False)
        self.none("wait")

    def test_wait_the_same(self):
        for number, day in enumerate(DAYS[-20:]):
            self.task(day, born=day - timedelta(days=number % 6))
            self.task(day, born=day - timedelta(days=number * 5 % 6), timed=False)
        self.none("wait")

    # A task that goes to a later day again and again
    def push(self, times, undo=False):
        self.at("2026-12-14T09:00")
        key = self.add("Call the garage", "2026-12-14T10:00")
        for number in range(times):
            self.at(f"2026-12-{15 + number}T09:00")
            self.cal.change(key, {"start": f"2026-12-{16 + number}T10:00"}, "you")
            if undo:
                self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")
        self.at(WED)
        self.give_each_change_its_own_day()
        return key

    def give_each_change_its_own_day(self):
        """The list of changes has the real time, also when the test sets another one."""
        with self.cal.store.open() as db:
            for number, row in enumerate(db.execute("SELECT id FROM change ORDER BY id").fetchall()):
                moment = f"2026-12-{14 + min(number, 8):02}T08:00:00Z"
                db.execute("UPDATE change SET at = ? WHERE id = ?", (moment, row["id"]))

    def test_pushed(self):
        key = self.push(4)
        finding = self.one("pushed")
        self.assertEqual(finding["title"], "“Call the garage” went to a later day 4 times.")
        self.assertEqual((finding["about"], finding["chart"]["kind"]), (f"item:{key}", "jumps"))
        self.assertEqual(len(finding["chart"]["days"]), 5)

    def test_pushed_two_times(self):
        self.push(2)
        self.none("pushed")

    def test_pushed_and_taken_back(self):
        self.push(4, undo=True)
        self.none("pushed")

    def test_pushed_and_done(self):
        self.cal.set_state(self.push(4), "done", "you")
        self.none("pushed")

    # The oldest task
    def test_oldest(self):
        self.task(TODAY, title="Sort the photos", timed=False, done=False, born=TODAY - timedelta(days=40))
        self.task(TODAY, title="New", timed=False, done=False, born=TODAY - timedelta(days=4))
        finding = self.one("oldest")
        self.assertEqual(finding["title"], "“Sort the photos” waits for 40 days.")
        self.assertEqual(finding["from"], "2 open tasks without a day")
        self.assertEqual(len(press(self.cal, finding["id"], "you")["proposal"]["lines"]), 1)

    def test_oldest_is_young(self):
        self.task(TODAY, timed=False, done=False, born=TODAY - timedelta(days=27))
        self.none("oldest")


if __name__ == "__main__":
    unittest.main()

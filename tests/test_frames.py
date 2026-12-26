"""A habit as a frame: other things stand in it, and Plan puts the tasks of its lists there."""

import json

from core import api, assist, ics, numbers, propose, talk, tools
from core.clock import Wrong, to_day
from core.room import free_hours
from tests.base import Case
from tests.plans import DAY, NEXT_DAY, counted_minutes, planned

ON_THURSDAYS = {"kind": "days", "days": [3]}


class Frame(Case):
    def setUp(self):
        super().setUp()
        self.work = self.cal.put_simple("list", {"name": "Work"}, "you")["id"]
        self.home = self.cal.put_simple("list", {"name": "House"}, "you")["id"]
        self.job = self.habit("Job", minutes=480, time="09:00", frame=True, inside=[self.work], goal=ON_THURSDAYS)

    def conflicts(self, start=DAY, end=NEXT_DAY):
        return sorted(block["title"] for block in self.cal.range(start, end)["blocks"] if block["conflict"])

    def plan(self, start=DAY, end=NEXT_DAY, **more):
        return planned(self.cal, start, end, **more)

    def test_plan_fills_it_with_tasks_of_its_lists_without_a_day(self):
        self.add("Meeting", f"{DAY}T10:00", 360, kind="event")
        for order, (title, minutes, where) in enumerate(
            (
                ("Report", 60, self.work),
                ("Letter", 60, self.work),
                ("Drill", 60, self.work),
                ("Lamp", 30, self.home),
            )
        ):
            self.add(title, None, minutes, list_id=where, ord=order)
        self.assertEqual(self.plan(), ([], []))  # only when it is asked for
        lines, missed = self.plan(fill=True)
        self.assertEqual(lines, [("Report", "12-24T09:00", "10:00"), ("Letter", "12-24T16:00", "17:00")])
        self.assertEqual(missed, ["1 more task"])  # the evening is free, but a task without a day waits
        self.assertNotIn("Lamp", str(self.plan(fill=True)))

    def test_what_stands_in_it_does_not_overlap_with_it(self):
        self.add("Meeting", f"{DAY}T09:00", 60, kind="event")
        self.add("Late meeting", f"{DAY}T16:30", 60, kind="event")  # it begins inside and ends after it
        self.add("Early call", f"{DAY}T08:30", 45)  # it begins before it and ends inside
        self.assertEqual(self.conflicts(), ["Early call", "Meeting"])  # these two, because of each other
        self.habit("Lunch", minutes=30, time="12:00", goal=ON_THURSDAYS)
        self.assertNotIn("Lunch", self.conflicts())

    def test_two_things_inside_and_two_frames_still_overlap(self):
        self.add("Meeting", f"{DAY}T10:00", 60, kind="event")
        self.add("Another", f"{DAY}T10:30", 60, kind="event")
        self.assertEqual(self.conflicts(), ["Another", "Meeting"])
        self.habit("Course", minutes=120, time="16:00", frame=True, goal=ON_THURSDAYS)
        self.assertEqual(self.conflicts(), ["Another", "Course", "Job", "Meeting"])

    def test_the_switch_goes_off_again(self):
        self.add("Meeting", f"{DAY}T10:00", 60, kind="event")
        self.cal.put_habit({"id": self.job, "frame": False}, "you")
        self.assertEqual(self.conflicts(), ["Job", "Meeting"])
        self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")
        self.assertEqual(self.conflicts(), [])

    def test_a_list_that_is_not_there(self):
        with self.assertRaises(Wrong):
            self.cal.put_habit({"id": self.job, "inside": ["nothing"]}, "you")

    def test_no_list_goes_in_by_itself(self):
        self.cal.put_habit({"id": self.job, "inside": []}, "you")
        self.add("Report", DAY, 60, list_id=self.work)
        self.assertEqual(self.plan()[0], [("Report", "12-24T08:00", "09:00")])
        self.cal.change(self.cal.tasks()[0]["id"], {"minutes": 90}, "you")
        self.assertEqual(self.plan()[0], [("Report", "12-24T17:00", "18:30")])

    def test_the_tasks_of_its_lists_go_in_first_and_all_others_stay_out(self):
        self.add("Meeting", f"{DAY}T09:00", 90, kind="event")
        self.add("Report", DAY, 60, list_id=self.work, ord=0)
        self.add("Laundry", DAY, 90, list_id=self.home, ord=1)
        self.habit("Swim", minutes=90, goal=ON_THURSDAYS)
        self.assertEqual(
            self.plan(),
            (
                [
                    ("Swim", "12-24T17:00", "18:30"),
                    ("Report", "12-24T10:30", "11:30"),
                    ("Laundry", "12-24T18:30", "20:00"),
                ],
                [],
            ),
        )

    def test_a_full_frame(self):
        self.add("Meeting", f"{DAY}T09:00", 450, kind="event")
        self.add("Report", DAY, 60, list_id=self.work)
        self.assertEqual(self.plan()[0], [("Report", "12-24T08:00", "09:00")])
        self.add("Mail", DAY, 30, list_id=self.work)  # the last half hour of the frame
        self.assertIn(("Mail", "12-24T16:30", "17:00"), self.plan()[0])

    def test_the_frame_of_a_later_day_comes_before_other_free_time(self):
        key = self.add("Report", None, 60, list_id=self.work)
        self.assertEqual(self.plan("2026-12-23", "2026-12-26", ids=[key])[0], [("Report", "12-24T09:00", "10:00")])

    def test_the_free_time_of_the_others_has_no_frame_in_it(self):
        self.assertEqual(
            free_hours(self.cal, to_day(DAY), to_day(NEXT_DAY))[DAY], [["08:00", "09:00"], ["17:00", "22:00"]]
        )

    def test_a_frame_gets_its_time_as_each_habit_and_an_event_is_not_in_its_way(self):
        self.cal.put_habit({"id": self.job, "time": None}, "you")
        self.add("Dentist", f"{DAY}T10:00", 60, kind="event")
        self.add("Call", f"{DAY}T08:00", 30)  # a task with a time is
        self.habit("Read", minutes=30, goal=ON_THURSDAYS)
        self.assertEqual(self.plan()[0], [("Job", "12-24T08:30", "16:30"), ("Read", "12-24T16:30", "17:00")])
        self.add("Another call", f"{DAY}T15:00", 30)  # no free time without tasks: they stand in it
        self.assertEqual(self.plan()[0][0], ("Job", "12-24T08:00", "16:00"))

    def test_a_frame_does_not_move_away_from_what_stands_in_it(self):
        self.add("Meeting", f"{DAY}T10:00", 60, kind="event")
        self.assertEqual(self.plan(), ([], []))

    def test_a_frame_that_is_early_opens_before_your_hours(self):
        self.cal.put_habit({"id": self.job, "time": "06:00", "minutes": 120}, "you")
        self.add("Report", DAY, 60, list_id=self.work)
        row = api.call(self.cal, "POST", "/plan", None, {"from": DAY, "to": NEXT_DAY})["proposal"]
        self.assertEqual(row["lines"][0]["start"], f"{DAY}T06:00")
        self.assertEqual(api.call(self.cal, "GET", "/proposals")["proposals"][0]["lines"][0]["warn"], "")

    def test_a_frame_over_midnight(self):
        self.cal.put_habit({"id": self.job, "time": "21:00", "minutes": 360}, "you")
        self.add("Round", f"{DAY}T23:30", 60, kind="event")
        self.assertEqual(self.conflicts(DAY, "2026-12-26"), [])
        self.add("Report", NEXT_DAY, 60, list_id=self.work)
        self.assertEqual(self.plan(DAY, "2026-12-26")[0], [("Report", "12-25T00:30", "01:30")])

    def test_one_day_shorter_later_and_skipped(self):
        self.add("Meeting", f"{DAY}T10:00", 60, kind="event")
        self.add("Report", DAY, 60, list_id=self.work)
        self.cal.set_occurrence(self.job, DAY, {"start": f"{DAY}T13:00", "end": f"{DAY}T15:00"}, "you")
        self.assertEqual(self.starts(DAY, title="Meeting"), [f"{DAY}T10:00"])  # what stands in it stays where it is
        self.assertEqual(self.plan()[0], [("Report", "12-24T13:00", "14:00")])
        self.cal.set_occurrence(self.job, DAY, {"state": "skipped"}, "you")
        self.assertEqual(self.plan()[0], [("Report", "12-24T08:00", "09:00")])

    def test_done_and_open_things_inside(self):
        done = self.add("Mail", f"{DAY}T09:00", 60)
        self.cal.set_state(done, "done", "you")
        self.add("Report", DAY, 60, list_id=self.work)
        self.assertEqual((self.conflicts(), self.plan()[0]), ([], [("Report", "12-24T10:00", "11:00")]))

    def test_a_proposal_inside_it_does_not_overlap(self):
        self.add("Meeting", f"{DAY}T10:00", 60, kind="event")
        key = self.add("Report", None, 60, list_id=self.work)
        for start, warn in ((f"{DAY}T12:00", ""), (f"{DAY}T10:30", "Overlaps with Meeting.")):
            line = propose.check(self.cal, {"do": "place", "owner": f"item:{key}", "start": start})
            self.assertEqual(propose.warn(self.cal, [line])[0]["warn"], warn)

    def test_the_agent_knows_that_it_is_a_frame(self):
        self.add("Meeting", f"{DAY}T10:00", 60, kind="event")
        shown = tools.show(self.cal, {"from": DAY})["days"][DAY]
        job = next(block for block in shown["blocks"] if block["title"] == "Job")
        self.assertEqual(
            (job["frame"], job["in_it"], job["free_in_it"], job["for_the_lists"]),
            ("other things may stand in it", ["Meeting"], ["09:00-10:00", "11:00-17:00"], ["Work"]),
        )
        self.assertEqual(shown["free"], ["08:00-09:00", "17:00-22:00"])
        talk.put(self.cal, {"about": f"habit:{self.job}", "key": DAY, "agent": "default", "session": "s1"})
        said = talk.facts(self.cal, "s1")
        self.assertIn('"for_the_lists": [', said)
        self.assertIn(
            "Job 09:00-17:00 (a frame, other things may stand in it. Free in it: 09:00-10:00, 11:00-17:00, "
            "for tasks of Work)",
            said,
        )

    def test_an_agent_that_cuts_a_task_uses_the_frame(self):
        key = self.add("Report", None, None, list_id=self.work)
        seen = []

        def model(instructions, data, schema):
            seen.append(json.loads(data))
            return {
                "blocks": [
                    {"title": "Draft", "minutes": 60, "day": "d0"},
                    {"title": "Check", "minutes": 30, "day": "d0"},
                ]
            }

        self.add("Meeting", f"{DAY}T09:30", 60, kind="event")
        lines, _ = assist.plan(self.cal, model, [key], to_day(DAY), to_day(NEXT_DAY))
        self.assertEqual(
            [(line["title"], line["start"][11:]) for line in lines], [("Draft", "10:30"), ("Check", "11:30")]
        )
        first_day = next(iter(seen[0]["days"].values()))
        self.assertEqual(first_day["free_minutes"], {"morning": 180, "afternoon": 360, "evening": 240})

    def test_outside_it_is_a_normal_event(self):
        self.assertIn("SUMMARY:Job", ics.feed(self.cal).decode())

    def test_the_time_is_not_counted_two_times(self):
        self.at("2026-12-24T20:00")
        self.cal.set_occurrence(self.job, DAY, {"state": "done"}, "you")
        self.assertEqual(self.cal.habit_week(self.cal.store.get("habit", self.job), to_day(DAY))["done"], 1)
        key = self.add("Report", f"{DAY}T10:00", 60, list_id=self.work)
        for owner, start, end in (
            (f"habit:{self.job}", "09:00", "12:00"),
            (f"item:{key}", "10:00", "11:00"),
            (f"item:{key}", "13:00", "13:30"),
        ):
            self.cal.focus_add({"owner": owner, "start": f"{DAY}T{start}", "end": f"{DAY}T{end}"}, "you")
        self.assertEqual(counted_minutes(self.cal), {"Job": 120, "Report": 90})
        self.assertEqual(numbers.page(self.cal)["day"]["focus"], 210)

        self.add("Meeting", f"{DAY}T15:00", 60, kind="event")
        self.assertEqual(counted_minutes(self.cal, "planned"), {"Job": 360, "Report": 60, "Meeting": 60})
        self.assertEqual(numbers.page(self.cal)["day"]["next"], None)

    def test_the_next_thing_is_what_stands_in_the_frame(self):
        self.add("Meeting", f"{DAY}T10:00", 60, kind="event")
        for now, doing, coming in (("08:00", None, "Meeting"), ("10:30", "Meeting", None), ("12:00", None, None)):
            self.at(f"{DAY}T{now}")
            day = numbers.page(self.cal)["day"]
            self.assertEqual(day["doing"] and day["doing"]["title"], doing)
            self.assertEqual(day["next"] and day["next"]["title"], coming)

    def test_hours_a_week_count_its_full_length(self):
        self.cal.put_habit({"id": self.job, "goal": {"kind": "hours", "n": 20}, "time": None}, "you")
        self.cal.set_occurrence(self.job, "new", {"start": f"{DAY}T09:00"}, "you")
        self.add("Meeting", f"{DAY}T10:00", 60, kind="event")
        self.assertEqual(self.cal.habit_week(self.cal.store.get("habit", self.job), to_day(DAY))["planned"], 8)

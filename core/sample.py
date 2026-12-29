"""A sample for a first look, for pictures and for tests. All of it is invented."""

from datetime import timedelta

from . import clock, past, propose

LISTS = {
    "Atelier": {"color": "violet", "folder": "Work"},
    "Clients": {"color": "orange", "folder": "Work"},
    "House": {"color": "teal"},
    "Travel": {"color": "cyan"},
    "Novel": {"color": "pink"},
}
PLACES = {"Home": "green", "Studio": "blue", "Client": "orange", "Porto": "cyan"}
WEEK_OF_PLACES = (
    {"00:00": "Studio"},
    {"00:00": "Home"},
    {"00:00": "Studio"},
    {"00:00": "Client", "14:00": "Home"},
    {"00:00": "Home"},
    {"00:00": "Home"},
    {"00:00": "Home"},
)
MANY_JOBS = "website stuff for the bakery, texts and pictures and the form that is broken"


def fill(cal, who="sample"):
    """Fill an empty calendar. The days are around today, so the sample always looks alive."""
    if cal.store.all("item", "1 LIMIT 1") or cal.store.all("place"):
        return False
    sample = Sample(cal, who)
    sample.add_places()
    sample.add_lists()
    sample.add_events()
    sample.add_the_next_weeks()
    sample.add_dated_tasks()
    sample.add_repeated_tasks()
    sample.add_other_tasks()
    sample.add_tasks_with_steps_and_subtasks()
    sample.add_special_days()
    sample.add_habits()
    sample.live_this_week()
    past.fill(cal, who, sample.lists, sample.habits, sample.monday)
    return True


class Sample:
    """The calendar that gets filled, with the ids of the places, lists, sections and habits by their names."""

    def __init__(self, cal, who):
        self.cal = cal
        self.who = who
        self.today = cal.now().date()
        self.monday = clock.monday(self.today)
        self.places = {}
        self.lists = {}
        self.sections = {}
        self.habits = {}
        self.poster = None

    def day(self, number):
        """0 is the Monday of this week."""
        return str(self.monday + timedelta(days=number))

    def at(self, number, time):
        return f"{self.day(number)}T{time}"

    def days_of_this_week_that_are_over(self):
        """Yesterday first."""
        return [self.today - timedelta(days=back) for back in range(1, self.today.weekday() + 1)]

    def add_simple(self, table, **fields):
        return self.cal.put_simple(table, fields, self.who)["id"]

    def add_places(self):
        for name, color in PLACES.items():
            self.places[name] = self.add_simple("place", name=name, color=color)

        def parts(day):
            return [[begin, self.places[name]] for begin, name in day.items()]

        first_week = str(self.monday - timedelta(weeks=past.WEEKS))
        self.cal.set_week([parts(day) for day in WEEK_OF_PLACES], first_week, self.who)
        self.cal.set_places([self.day(1)], parts({"00:00": "Client"}), self.who)
        self.cal.set_places([self.day(9)], parts({"00:00": "Home", "13:00": "Studio"}), self.who)
        self.add_other_times()

    def add_other_times(self):
        """A trip, and three weeks that begin later in the studio."""
        self.be_at("Porto", self.today + timedelta(days=12), 5)
        self.be_at("Studio", self.monday + timedelta(weeks=4), 19, hours=["11:00", "19:00"], weekdays=[0, 1, 2, 3, 4])

    def be_at(self, place, first, days, **more):
        last = first + timedelta(days=days - 1)
        self.cal.be_at({"place": self.places[place], "first": str(first), "last": str(last), **more}, self.who)

    def add_lists(self):
        folders = {None: None, "Work": self.add_simple("folder", name="Work")}
        for name, look in LISTS.items():
            folder = folders[look.get("folder")]
            self.lists[name] = self.add_simple("list", name=name, color=look["color"], folder_id=folder)
        for name in ("Ideas", "In work", "Waiting"):
            self.sections[name] = self.add_simple("section", name=name, list_id=self.lists["Atelier"])

    def add_item(self, title, start=None, minutes=None, where=None, **more):
        """where: the name of a list, else it goes into the inbox."""
        data = {"title": title, "list_id": self.lists.get(where, "inbox"), **more}
        if minutes:
            data["minutes"] = minutes
        if start:
            data["start"] = start
        return self.cal.add(data, self.who)["id"]

    def add_events(self):
        every_day = "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"
        self.add_item("Stand-up", self.at(0, "09:30"), 15, "Clients", kind="event", rrule=every_day)
        self.add_item("Lunch with Mira", self.at(2, "12:30"), 60, kind="event", place_id=self.places["Studio"])
        self.add_item(
            "Client workshop",
            self.at(1, "10:00"),
            180,
            "Clients",
            kind="event",
            place_id=self.places["Client"],
            note="Room 4. Bring the printed plans.",
        )
        self.add_item("Dentist", self.at(3, "15:30"), 45, "House", kind="event")
        self.add_item("Concert", self.at(4, "19:30"), 150, kind="event")
        self.add_item("Trade fair", self.day(9), None, "Clients", kind="event", end=self.day(11), all_day=True)

    def add_the_next_weeks(self):
        in_work = self.sections["In work"]
        self.add_item("Dinner with Mira", self.at(8, "18:30"), 120, kind="event")
        self.add_item("Write to the museum", self.at(7, "11:00"), 30, "Clients")
        self.add_item("Bake a cake", self.at(12, "11:00"), 90, "House")
        self.add_item("Meeting with the bakery", self.at(17, "10:00"), 60, "Clients", kind="event")
        self.add_item("Print the posters", self.at(18, "14:00"), 60, "Atelier", section_id=in_work)
        self.add_item("Haircut", self.at(22, "11:00"), 45, kind="event")
        self.add_item("Workshop at the museum", self.at(24, "10:00"), 180, "Clients", kind="event")
        self.add_item("Walk by the river", self.at(26, "15:00"), 120, kind="event")
        self.add_item("Hang the pictures", self.at(29, "14:00"), 120, "Atelier", section_id=in_work)
        self.add_item("Read from the novel in the bookshop", self.at(31, "19:00"), 90, "Novel", kind="event")

    def add_dated_tasks(self):
        in_work = self.sections["In work"]
        steps = [
            {"text": "Collect three references", "done": True},
            {"text": "Draw two sketches"},
            {"text": "Choose the paper"},
        ]
        self.poster = self.add_item(
            "Design the poster",
            self.at(0, "14:00"),
            120,
            "Atelier",
            priority=5,
            tags=["design"],
            section_id=in_work,
            checklist=steps,
        )
        self.add_item("Send the offer to the bakery", self.at(2, "15:00"), 45, "Clients", priority=5, tags=["mail"])
        self.add_item("Order paint samples", self.at(4, "10:00"), 30, "Atelier", tags=["shop"], section_id=in_work)
        self.add_item(
            "Review the contract",
            self.at(3, "09:45"),
            60,
            "Clients",
            priority=3,
            tags=["law"],
            note="Look at the part about delays.",
        )

    def add_repeated_tasks(self):
        plants = self.add_item("Water the plants", self.day(-12), None, "House", rrule="FREQ=WEEKLY;BYDAY=WE,SA")
        for number in (-12, -9, -5, -2):
            self.cal.set_state(plants, "done", self.who, self.day(number))
        rent_day = self.day(8)
        if self.monday.day > 20:
            rent_day = str((self.monday + timedelta(days=9)).replace(day=1))
        self.add_item("Pay the rent", rent_day, None, "House", priority=3, rrule="FREQ=MONTHLY")

    def add_other_tasks(self):
        ideas, waiting = self.sections["Ideas"], self.sections["Waiting"]
        self.add_item("Call the printer", self.day(3), 20, "Atelier", tags=["phone"], section_id=waiting)
        self.add_item("Sort the photos of the summer", None, 90, "House")
        self.add_item("Book the train to Porto", None, 20, "Travel", priority=3, tags=["shop"])
        self.add_item("Read the report about recycled ink", None, 60, "Atelier", tags=["read"], section_id=ideas)
        self.add_item(MANY_JOBS, None, None, "Clients")
        self.add_item("Fix the kitchen lamp", None, 30, "House", priority=1)

    def add_tasks_with_steps_and_subtasks(self):
        steps = [{"text": "Cut the first page"}, {"text": "Check the names"}, {"text": "Read it aloud"}]
        self.add_item("Revise chapter three", None, 45, "Novel", priority=3, checklist=steps)

        reading = self.add_item("Prepare the reading", None, None, "Novel", tags=["reading"])
        self.add_item("Choose two scenes", None, 30, "Novel", parent_id=reading)
        self.add_item("Write the introduction", None, 45, "Novel", parent_id=reading)
        self.add_item("Practise with a clock", None, 30, "Novel", parent_id=reading)

        steps = [{"text": "Cover the floor"}, {"text": "Clean the brushes"}]
        balcony = self.add_item("Renew the balcony", self.at(5, "10:00"), 180, "House", checklist=steps)
        self.add_item("Sand the boards", self.at(5, "11:00"), 60, "House", parent_id=balcony)
        self.add_item("Buy the wood oil", self.at(4, "17:15"), 30, "House", parent_id=balcony, tags=["shop"])

    def add_special_days(self):
        def add(title, special, where=None, **more):
            self.add_item(title, where=where, kind="special", special=special, **more)

        def in_days(number):
            return self.today + timedelta(days=number)

        add(
            "Mira",
            {"type": "birthday", **_years_ago(in_days(2), 30)},
            note="Likes: film cameras, dark chocolate, long walks\nShoes 38. No wool\n"
            "2024: a book about Lisbon\n2025: a green scarf",
        )
        add(
            "Grandpa Otto",
            {"type": "birthday", "month": in_days(13).month, "day": in_days(13).day, "year": None},
            note="Likes: chess, old maps. Call before ten.",
        )
        add("The studio", {"type": "anniversary", **_years_ago(self.today, 2)}, "Atelier")
        add("Payday", {"type": "payday", "day": 25, "weekend": "before"})
        add(
            "Trip to Porto",
            {"type": "countdown", "icon": "✈️"},
            start=str(in_days(12)),
            pinned=True,
            note="Flight in the morning. Take the small bag.",
        )
        opening = f"{in_days(19)}T18:00"
        add("The exhibition opens", {"type": "countdown", "icon": "🎨"}, "Atelier", start=opening)
        self.add_item("Packing list", None, None, "Travel", kind="note", note="Charger, notebook, rain jacket.")

    def add_habits(self):
        novel, atelier, clients = (self.lists[name] for name in ("Novel", "Atelier", "Clients"))
        habits = {
            "Write the novel": {
                "color": "pink",
                "minutes": 120,
                "time": "07:30",
                "goal": {"kind": "days", "days": [0, 1, 2, 3, 4]},
                "frame": True,
                "inside": [novel],
            },
            "Run": {"color": "green", "minutes": 45, "part": "evening", "goal": {"kind": "times", "n": 3}},
            "Learn Spanish": {
                "color": "amber",
                "minutes": 30,
                "time": "20:30",
                "goal": {"kind": "days", "days": [0, 2, 4, 6]},
            },
            "Piano": {
                "color": "cyan",
                "minutes": 60,
                "part": "afternoon",
                "goal": {"kind": "hours", "n": 2},
                "places": [self.places["Home"]],
            },
            "Job": {
                "color": "gray",
                "minutes": 450,
                "time": "09:30",
                "goal": {"kind": "days", "days": [0, 1, 2]},
                "frame": True,
                "inside": [atelier, clients],
            },
        }
        since = str(self.monday - timedelta(weeks=past.WEEKS))
        for name, habit in habits.items():
            self.habits[name] = self.cal.put_habit({"name": name, "since": since, **habit}, self.who)["id"]

    # What happened in this week. The weeks before it: past.py

    def live_this_week(self):
        with self.cal.store.change(self.who, "Sample"):
            for day in self.days_of_this_week_that_are_over():
                self.do_habits(day)
            self.run_on_monday()
            novel = {"start": self.at(3, "07:30"), "end": self.at(3, "08:30")}
            self.cal.set_occurrence(self.habits["Write the novel"], self.day(3), novel, self.who)
        self.focus_on_monday()
        self.focus_on_the_novel()
        self.finish_task("Clean the brushes", self.today - timedelta(days=1), 11, "Atelier")
        self.finish_task("Send the invoice to the bakery", self.today - timedelta(days=3), 12, "Clients")

    def do_habits(self, day):
        """The number of the day decides what is done, so the sample is the same each time on the same day."""
        for position, (name, id_) in enumerate(self.habits.items()):
            number = day.toordinal() + position
            if name == "Run" and number % 2 == 0:
                self.do_habit_without_days(id_, day, "18:15")
            elif name == "Piano" and number % 4 == 0:
                self.do_habit_without_days(id_, day, "16:00")
            elif name not in ("Run", "Piano") and self.is_day_of_habit(id_, day):
                self.cal.set_occurrence(id_, str(day), {"state": _state_by_number(number)}, self.who)

    def do_habit_without_days(self, id_, day, time):
        is_yesterday = day == self.today - timedelta(days=1)
        if is_yesterday or day == self.monday:
            return
        key = self.cal.set_occurrence(id_, "new", {"start": f"{day}T{time}"}, self.who)
        self.cal.set_occurrence(id_, key, {"state": "done"}, self.who)

    def is_day_of_habit(self, id_, day):
        plan = self.cal.plan_on(self.cal.store.get("habit", id_), day)
        return day.weekday() in plan["goal"]["days"]

    def run_on_monday(self):
        run = self.habits["Run"]
        key = self.cal.set_occurrence(run, "new", {"start": self.at(0, "18:15")}, self.who)
        if self.today > self.monday:
            self.cal.set_occurrence(run, key, {"state": "done"}, self.who)

    def focus_on_monday(self):
        poster, novel = f"item:{self.poster}", f"habit:{self.habits['Write the novel']}"
        for start, end, owner in (("14:05", "14:55", poster), ("15:05", "15:50", poster), ("07:50", "09:10", novel)):
            if self.at(0, end) < clock.wall(self.cal.now()):
                self.add_focus(self.at(0, start), self.at(0, end), owner)

    def focus_on_the_novel(self):
        for day in self.days_of_this_week_that_are_over():
            if day == self.monday:
                continue
            end = f"{8 + day.toordinal() % 3:02}:{25 + day.toordinal() % 30}"
            self.add_focus(f"{day}T08:00", f"{day}T{end}", f"habit:{self.habits['Write the novel']}")

    def add_focus(self, start, end, owner):
        self.cal.focus_add({"start": start, "end": end, "owner": owner}, self.who)

    def finish_task(self, title, day, hour, where):
        id_ = self.add_item(title, f"{day}T{hour}:00", 30, where)
        with self.cal.store.change(self.who, "Sample") as change:
            change.put("item", {"id": id_, "state": "done", "done_at": f"{day}T{hour + 1}:00"})


def _years_ago(day, years):
    """The date of a special day. Only each fourth year has a 29 February, so then the year stays open."""
    is_leap_day = (day.month, day.day) == (2, 29)
    return {"month": day.month, "day": day.day, "year": None if is_leap_day else day.year - years}


def _state_by_number(number):
    if number % 17 == 0:
        return "skipped"
    return "open" if number % 11 == 0 else "done"


def proposal(cal):
    """A proposal as an agent makes it, for the pictures."""
    owner_of = {item["title"]: f"item:{item['id']}" for item in cal.store.all("item")}
    tomorrow = cal.now().date() + timedelta(days=1)
    lines = [
        {
            "do": "edit",
            "owner": owner_of[MANY_JOBS],
            "why": "The title names three jobs. The steps separate them.",
            "set": {
                "title": "Repair the website of the bakery",
                "minutes": 120,
                "tags": ["web"],
                "steps": ["Write the texts of the start page", "Choose five pictures", "Repair the contact form"],
            },
        },
        {
            "do": "place",
            "owner": owner_of["Read the report about recycled ink"],
            "start": f"{tomorrow}T11:00",
            "end": f"{tomorrow}T12:00",
            "why": "A quiet hour before lunch.",
        },
        {
            "do": "place",
            "owner": owner_of["Fix the kitchen lamp"],
            "start": f"{tomorrow}T17:00",
            "end": f"{tomorrow}T17:30",
            "why": "You are at home then.",
        },
        {
            "do": "add",
            "why": "The offer needs an answer.",
            "item": {"title": "Ask the bakery about the offer", "start": f"{tomorrow}T14:00", "minutes": 15},
        },
    ]
    return propose.store(
        cal, "rearrange", "agent:planner", "A calmer end of the week", [propose.check(cal, line) for line in lines]
    )


if __name__ == "__main__":
    import os
    import pathlib
    import sys

    from .calendar import Calendar

    folder = pathlib.Path(sys.argv[1])
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if not fill(Calendar(folder / "data.db", zone=os.environ.get("CALENDAR_ZONE"))):
        sys.exit("This calendar is not empty: nothing was changed.")
    print("The sample is in.")

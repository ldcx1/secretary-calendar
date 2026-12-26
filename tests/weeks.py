"""What the tests of the page "Numbers" share: the last weeks of a person, written straight into the tables."""

import json
from datetime import date, timedelta

from core import clock
from core.numbers.facts import Facts
from core.numbers.findings import findings

from .base import Case

TODAY = date(2026, 12, 23)
DAYS = [TODAY - timedelta(days=n) for n in range(84, 0, -1)]  # the 12 weeks up to yesterday, the oldest day first


class Weeks(Case):
    """The rows wait in `self.rows` until `save` writes them all: that is quicker than one change after the other."""

    def setUp(self):
        super().setUp()
        self.number = 0
        self.rows = {"item": [], "occ": [], "focus": [], "place_day": []}

    def new_key(self, prefix):
        self.number += 1
        return f"{prefix}{self.number}"

    def add_list(self, name="Work"):
        return self.cal.put_simple("list", {"name": name, "color": "teal"}, "you")["id"]

    def task(
        self,
        day,
        at="10:00",
        plan=30,
        real=None,
        late=0,
        where="inbox",
        done=True,
        born=None,
        title="A task",
        timed=True,
    ):
        """plan, real: minutes. late: the minutes between the plan and the focus. born: the day when it was written
        down."""
        key = self.new_key("t")
        start = clock.to_wall(f"{day}T{at}")
        end = clock.wall(start + timedelta(minutes=plan))
        self.rows["item"].append(
            {
                "id": key,
                "kind": "task",
                "title": title,
                "list_id": where,
                "start": clock.wall(start) if timed else None,
                "end": end if timed else None,
                "all_day": 0,
                "minutes": plan,
                "state": "done" if done else "open",
                "done_at": end if done else None,
                "created_at": f"{born or day}T06:00:00Z",
                "tz": self.zone,
                "tags": "[]",
                "priority": 0,
            }
        )
        if real:
            begin = start + timedelta(minutes=late)
            self.focus(begin.date(), f"{begin:%H:%M}", real, f"item:{key}")
        return key

    def focus(self, day, at, minutes, owner=None, round_=None):
        key = self.new_key("f")
        start = clock.to_wall(f"{day}T{at}")
        self.rows["focus"].append(
            {
                "id": key,
                "round": round_ or key,
                "owner": owner,
                "title": "Focus",
                "start": clock.wall(start),
                "end": clock.wall(start + timedelta(minutes=minutes)),
                "state": "done",
            }
        )

    def day_of_habit(self, habit, day, at, done, minutes=45):
        key = self.new_key(f"{day}~")
        start = clock.to_wall(f"{day}T{at}")
        self.rows["occ"].append(
            {
                "id": f"{habit}|{key}",
                "owner": f"habit:{habit}",
                "key": key,
                "start": clock.wall(start),
                "end": clock.wall(start + timedelta(minutes=minutes)),
                "state": "done" if done else "open",
            }
        )

    def runs(self, morning, evening, each=12):
        """The same number of runs in the morning and in the evening. morning(n), evening(n): is run n done?"""
        run = self.habit(since=str(DAYS[0]), goal={"kind": "times", "n": 7}, minutes=45)
        for number in range(each):
            self.day_of_habit(run, DAYS[6 * number], "08:00", morning(number))
            self.day_of_habit(run, DAYS[6 * number + 3], "19:00", evening(number))

    def at_place(self, day, *parts):
        self.rows["place_day"].append({"day": str(day), "parts": json.dumps(parts)})

    def save(self):
        with self.cal.store.open() as db:
            db.execute("BEGIN")
            for table, rows in self.rows.items():
                for row in rows:
                    db.execute(
                        f"INSERT OR REPLACE INTO {table} ({', '.join(row)}) VALUES ({', '.join('?' * len(row))})",
                        tuple(row.values()),
                    )
                rows.clear()
            db.execute("COMMIT")

    def found(self, rule=None):
        self.save()
        return [finding for finding in findings(Facts(self.cal)) if rule in (None, finding["rule"])]

    def one(self, rule):
        found = self.found(rule)
        self.assertEqual(len(found), 1, f"{rule}: {[finding['title'] for finding in found]}")
        finding = found[0]
        self.assertNotIn("because", finding["title"].lower())
        for part in (finding["title"], finding["from"], finding["act"]["text"], finding["rows"], finding["chart"]):
            self.assertTrue(part)
        return finding

    def none(self, rule):
        self.assertEqual([finding["title"] for finding in self.found(rule)], [])


def dice_weeks(case, dice, weeks):
    """The data of a person without any pattern: each hour, length, place and result comes from the dice."""
    lists = ["inbox"] + [case.add_list(name) for name in "ABC"]
    places = [case.place(name) for name in "XYZ"]
    begin = TODAY - timedelta(weeks=weeks)
    habits = [case.habit(name, since=str(begin), minutes=45, goal={"kind": "times", "n": 7}) for name in "PQR"]
    for day in clock.days(begin, TODAY):
        case.at_place(day, ["00:00", dice.choice(places)])
        for _ in range(dice.choice((0, 1, 2, 2, 3, 3, 4, 5, 6))):
            dice_task(case, dice, day, lists)
        for habit in habits:
            if dice.random() < 0.6:
                at = f"{dice.randrange(7, 21):02}:{dice.choice(('00', '15', '30', '45'))}"
                case.day_of_habit(habit, day, at, dice.random() < 0.6)
        for _ in range(dice.choice((0, 1, 2))):
            at = f"{dice.randrange(8, 21):02}:{dice.randrange(60):02}"
            case.focus(day, at, max(3, int(dice.lognormvariate(3.4, 0.5))))


def dice_task(case, dice, day, lists):
    plan = dice.choice((15, 30, 30, 45, 60, 90))
    done = dice.random() < 0.62
    real = max(2, int(plan * dice.lognormvariate(0, 0.5))) if done and dice.random() < 0.5 else None
    case.task(
        day,
        f"{dice.randrange(8, 21):02}:{dice.randrange(0, 60, 5):02}",
        plan,
        real,
        late=int(dice.gauss(0, 20)),
        where=dice.choice(lists),
        done=done,
        born=day - timedelta(days=int(dice.expovariate(1 / 6))),
        timed=bool(real) or dice.random() < 0.8,
    )

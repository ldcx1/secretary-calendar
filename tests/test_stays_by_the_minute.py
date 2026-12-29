"""A second, slow model of the rule for places: who says it for each minute? Random stays must give the same days as
core/stays.py, also when they are planned in another order, and after some of them are gone."""

import random
from datetime import timedelta

from core import clock
from core.clock import Wrong
from tests.test_stays import StaysCase

MONDAY = clock.to_day("2027-01-04")
DAYS = list(clock.days(MONDAY, MONDAY + timedelta(days=30)))
MINUTES = 24 * 60
SETS = 60


def minutes_of(parts):
    """The place of each minute."""
    found = [None] * MINUTES
    for begin, place in parts:
        first = clock.minutes_of(begin)
        found[first:] = [place] * (MINUTES - first)
    return found


def hour(number):
    return f"{number:02}:00"


def with_hours(below, stay, home):
    """Other hours of one place. Its hours that touch the new ones go to what is beside them."""
    place = stay["place"]
    begin, end = (clock.minutes_of(time) for time in stay["hours"])
    outside = None if home == place and all(there == place for there in below) else home
    result = list(below)
    low = 0
    while low < MINUTES:
        high = low
        while high < MINUTES and below[high] == below[low]:
            high += 1
        if place is not None and below[low] == place and low <= end and high >= begin:
            before = below[low - 1] if low else outside
            after = below[high] if high < MINUTES else outside
            result[low:high] = [before if minute < begin else after for minute in range(low, high)]
        low = high
    result[begin:end] = [place] * (end - begin)
    return result


def places_on(day, weeks, stays, home):
    since = max(first for first in weeks if first <= str(day))
    result = minutes_of(weeks[since][day.weekday()])
    from_below = sorted(stays, key=lambda stay: (-stay["length"], stay["number"]))
    for stay in from_below:
        if not stay["first"] <= str(day) <= stay["last"] or day.weekday() not in stay["weekdays"]:
            continue
        result = with_hours(result, stay, home) if stay["hours"] else [stay["place"]] * MINUTES
    return result


class ByTheMinute(StaysCase):
    def setUp(self):
        super().setUp()
        self.dice = random.Random(20270104)
        lake_week = [[["00:00", self.home], ["12:00", self.lake]]] * 5 + [[["00:00", self.home]]] * 2
        self.cal.set_week(lake_week, "2027-01-18", "you")
        self.weeks = {row["since"]: row["days"] for row in self.cal.store.all("place_week")}

    def random_stay(self, number, length):
        first = MONDAY + timedelta(days=self.dice.randrange(12))
        begin = self.dice.randrange(23)
        has_hours = self.dice.random() < 0.6
        return {
            "number": number,
            "length": length,
            "place": self.dice.choice([self.home, self.office, self.lake, None]),
            "first": str(first),
            "last": str(first + timedelta(days=length)),
            "hours": [hour(begin), hour(self.dice.randrange(begin + 1, 25))] if has_hours else None,
            "weekdays": sorted(self.dice.sample(range(7), self.dice.randint(2, 7))),
        }

    def plan(self, stays):
        """Make them, and give back the ones that are possible with their ids."""
        made = []
        for stay in stays:
            try:
                key = self.cal.put_stay({k: v for k, v in stay.items() if k not in ("number", "length")}, "you")["id"]
            except Wrong:  # none of its days of the week is in it
                continue
            made.append({**stay, "id": key})
        return made

    def days(self):
        found = self.cal.places(DAYS[0], DAYS[-1] + timedelta(days=1))
        return [minutes_of(found.get(str(day), {"parts": []})["parts"]) for day in DAYS]

    def check(self, stays, about):
        for day, found in zip(DAYS, self.days(), strict=True):
            self.assertEqual(found, places_on(day, self.weeks, stays, self.home), f"{about}, {day}: {stays}")

    def test_random_stays_in_two_orders(self):
        for number in range(SETS):
            lengths = self.dice.sample(range(1, 20), 4)
            stays = [self.random_stay(place, length) for place, length in enumerate(lengths)]
            made = self.plan(stays)
            self.check(made, f"set {number}")
            for stay in made:
                self.cal.drop_stay(stay["id"], "you")
            again = self.plan(sorted(stays, key=lambda stay: -stay["number"]))
            self.check(again, f"set {number} in the other order")
            while again:
                self.cal.drop_stay(again.pop(0)["id"], "you")
                if len(again) == 2:
                    self.check(again, f"set {number} without two of them")

    def test_two_of_the_same_length(self):
        for number in range(SETS):
            made = self.plan([self.random_stay(place, 6) for place in range(3)])
            self.check(made, f"set {number}")
            for stay in made:
                self.cal.drop_stay(stay["id"], "you")

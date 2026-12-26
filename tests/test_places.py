"""Places: the normal week, a day that differs, and a block at the wrong place."""

from core import clock
from tests.base import Case


class Places(Case):
    def setUp(self):
        super().setUp()
        self.home, self.office = self.place("Home"), self.place("Office", "blue")
        self.cal.set_week([[["00:00", self.office]]] * 5 + [[["00:00", self.home]]] * 2, "2026-12-21", "you")

    def names(self, start, end):
        known = {self.home: "H", self.office: "O", None: "-"}
        return {
            d[8:]: "".join(known[p] for _, p in v["parts"])
            for d, v in self.cal.places(clock.to_day(start), clock.to_day(end)).items()
        }

    def test_week_and_one_other_day(self):
        self.cal.set_places(["2026-12-24"], [["00:00", self.home]], "you")
        self.assertEqual(
            self.names("2026-12-21", "2026-12-28"),
            {"21": "O", "22": "O", "23": "O", "24": "H", "25": "O", "26": "H", "27": "H"},
        )
        self.cal.set_places(["2026-12-24"], None, "you")
        self.assertEqual(self.names("2026-12-24", "2026-12-25"), {"24": "O"})

    def test_two_places_on_a_day(self):
        self.cal.set_places(["2026-12-23"], [["00:00", self.office], ["13:00", self.home]], "you")
        parts = self.cal.places(clock.to_day("2026-12-23"), clock.to_day("2026-12-24"))
        self.assertTrue(self.cal.at_place(parts, "2026-12-23T13:00", "2026-12-23T15:00", [self.home]))
        self.assertFalse(self.cal.at_place(parts, "2026-12-23T12:30", "2026-12-23T15:00", [self.home]))

    def test_a_new_week_does_not_change_the_past(self):
        self.cal.set_week([[["00:00", self.home]]] * 7, "2026-12-28", "you")
        self.assertEqual(
            self.names("2026-12-25", "2026-12-30"), {"25": "O", "26": "H", "27": "H", "28": "H", "29": "H"}
        )

    def test_a_new_week_counts_also_after_a_change_that_was_planned_for_later(self):
        self.cal.set_week([[["00:00", self.office]]] * 7, "2027-01-11", "you")
        self.cal.set_week([[["09:00", self.home]]] * 7, "2026-12-28", "you")
        self.assertEqual(self.names("2027-01-13", "2027-01-14"), {"13": "-H"})

    def test_a_day_follows_the_new_week_in_one_step(self):
        self.cal.set_places(["2026-12-24"], [["00:00", self.office]], "you")
        self.cal.set_week([[["00:00", self.home]]] * 7, "2026-12-23", "you", ["2026-12-24"])
        self.assertEqual(
            self.cal.range("2026-12-24", "2026-12-25")["places"]["2026-12-24"],
            {"parts": [["00:00", self.home]], "own": False},
        )
        self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")
        self.assertTrue(self.cal.range("2026-12-24", "2026-12-25")["places"]["2026-12-24"]["own"])

    def test_no_place_on_purpose(self):
        self.cal.set_places(["2026-12-24"], [], "you")
        self.assertEqual(self.names("2026-12-24", "2026-12-25"), {"24": ""})

    def test_wrong_place_is_seen(self):
        self.add("Fix the lamp", "2026-12-24T10:00", 30, place_id=self.home)
        self.assertEqual([b["wrong_place"] for b in self.cal.range("2026-12-24", "2026-12-25")["blocks"]], [True])

"""Lines that a person can write, and what comes of each one. A line is right when it does what the person means, or
when it says what it does not understand. A wrong plan and a lost word are the two faults."""

import unittest
from datetime import datetime

from core import quick_places

TWO_PLACES = "? Office or Office 2? Write the place at the end"
WHEN = "? When? For example: 3 to 17 January"
UNTIL_WHEN = "? Until when? For example: from 3 to 17 January"
FROM_WHEN = "? From which day? For example: from 2 August for 3 weeks"

# It is Wednesday, 23 December 2026.
OF_THE_FIRST_READER = """
home 3 to 17 January                              Home, 2027-01-03, 2027-01-17
home from 3 to 17 jan 2028                        Home, 2028-01-03, 2028-01-17
home January 3 to 17                              Home, 2027-01-03, 2027-01-17
home January 3 - January 17                       Home, 2027-01-03, 2027-01-17
home 3 January to 2 February                      Home, 2027-01-03, 2027-02-02
home 28 dec to 5 jan                              Home, 2026-12-28, 2027-01-05
home 3.1. to 17.1.                                Home, 2027-01-03, 2027-01-17
home 3.1.-17.1.                                   Home, 2027-01-03, 2027-01-17
home 3.-17.1.                                     ? 3.-17.1
home 3.1 - 17.1                                   Home, 2027-01-03, 2027-01-17
home 3/1 to 17/1                                  Home, 2027-01-03, 2027-01-17
home 1/3 to 1/17                                  ? 1/17
home 2027-01-03 to 2027-01-17                     Home, 2027-01-03, 2027-01-17
home 2027-01-03 2027-01-17                        Home, 2027-01-03, 2027-01-17
home 03.01.2027 - 17.01.2027                      Home, 2027-01-03, 2027-01-17
home 3rd to 17th of January                       Home, 2027-01-03, 2027-01-17
home between 3 and 17 January                     Home, 2027-01-03, 2027-01-17
home 3 until 17 January                           Home, 2027-01-03, 2027-01-17
home 3 through 17 January                         Home, 2027-01-03, 2027-01-17
home 3, 4 and 5 January                           ? 3, 4
home 3 and 10 January                             ? 3
home next week                                    Home, 2026-12-28, 2027-01-03
home this week                                    Home, 2026-12-23, 2026-12-27
home for the next two weeks                       Home, 2026-12-23, 2027-01-05
home next two weeks                               Home, 2026-12-23, 2027-01-05
home until Friday                                 Home, 2026-12-23, 2026-12-25
home till next friday                             Home, 2026-12-23, 2026-12-25
home from Friday                                  until when
home friday to sunday                             Home, 2026-12-25, 2026-12-27
home from saturday to tuesday                     Home, 2026-12-26, 2026-12-29
home next monday to wednesday                     Home, 2026-12-28, 2026-12-30
home tomorrow                                     Home, 2026-12-24, 2026-12-24
home tomorrow until 14:00                         Home, 2026-12-24, 2026-12-24, 00:00-14:00
home thursday until 14:00                         Home, 2026-12-24, 2026-12-24, 00:00-14:00
home thursday until 2pm                           Home, 2026-12-24, 2026-12-24, 00:00-14:00
office thursday 9 to 5                            Office, 2026-12-24, 2026-12-24, 09:00-17:00
office thursday 9-17                              Office, 2026-12-24, 2026-12-24, 09:00-17:00
office thursday 11 to 19                          Office, 2026-12-24, 2026-12-24, 11:00-19:00
office thursday morning                           ? morning
office 22:00 to 02:00 thursday                    ? 22:00 to 02:00
office 11 to 19 mon to fri for 3 weeks            Office, 2026-12-23, 2027-01-12, 11:00-19:00, 01234
office mon to fri 11 to 19 from 4 january for 3 weeks   Office, 2027-01-04, 2027-01-22, 11:00-19:00, 01234
office 11 to 19 from 4 to 22 january              Office, 2027-01-04, 2027-01-22, 11:00-19:00
office 4 to 22 january 11 to 19 on weekdays       Office, 2027-01-04, 2027-01-22, 11:00-19:00, 01234
office 4 to 8 january from 11                     Office, 2027-01-04, 2027-01-08, 11:00-24:00
office every friday in january                    Office, 2027-01-01, 2027-01-29, 4
office every friday until 5 february              Office, 2026-12-25, 2027-02-05, 4
office fridays for 4 weeks                        Office, 2026-12-25, 2027-01-15, 4
office every second friday                        ? every second
office every other friday                         ? every other
office every friday                               Office, 2026-12-25, always, 4
home all of august                                Home, 2027-08-01, 2027-08-31
home in august for three weeks                    from when
home first week of august                         ? first week of
home from august to september                     Home, 2027-08-01, 2027-09-30
home mid january                                  ? mid
home 31 February                                  ? 31 February
home 28 to 31 February                            ? 28 to 31 February
home 25 January to 31 February                    ? 31 February
home 30 to 31 April                               ? 30 to 31 April
home 29 February                                  Home, 2028-02-29, 2028-02-29
home 17 to 3 January                              ? 17
home 32 January                                   ? 32 January
home 3 to 17                                      when
Studio 54 on 3 January                            Studio 54, 2027-01-03, 2027-01-03
Office 2 3 to 5 January                           Office 2, 2027-01-03, 2027-01-05
office 2 january                                  two places
office 2 to 5 January                             two places
Office 2 to 5 pm thursday                         Office, 2026-12-24, 2026-12-24, 14:00-17:00
May's house 3 to 5 january                        May's house, 2027-01-03, 2027-01-05
mays house in may                                 new: mays house, 2027-05-01, 2027-05-31
Sun Beach on sunday                               Sun Beach, 2026-12-27, 2026-12-27
Friday Bar on saturday                            Friday Bar, 2026-12-26, 2026-12-26
second home 3 to 5 january                        Second home, 2027-01-03, 2027-01-05
not home 3 to 5 january                           ? not
home 3 to 5 january and 10 to 12 january          ? 10 to 12 january
home tomorrow, office friday                      ? home, friday
office until 14:00, then home, thursday           ? then home
home except friday next week                      ? except friday
home 24 december                                  Home, 2026-12-24, 2026-12-24
home 20 december                                  ? 20 december
home 20 to 28 december                            Home, 2026-12-20, 2026-12-28
home over new year                                ? over new year
home over christmas                               ? over christmas
home for a week from 4 january                    Home, 2027-01-04, 2027-01-10
home for 10 days                                  Home, 2026-12-23, 2027-01-01
home for a month from 1 february                  Home, 2027-02-01, 2027-02-28
home from 4 january for 0 weeks                   ? for 0 weeks
home in 2 weeks                                   Home, 2027-01-06, 2027-01-06
Paris 1 to 5 March                                new: Paris, 2027-03-01, 2027-03-05
Paris with Ana 1 to 5 March                       new: Paris with Ana, 2027-03-01, 2027-03-05
homme 3 to 5 january                              new: homme, 2027-01-03, 2027-01-05
away 3 to 5 january                               away, 2027-01-03, 2027-01-05
home weekend                                      Home, 2026-12-26, 2026-12-27
home next weekend                                 Home, 2027-01-02, 2027-01-03
home every weekend in january                     Home, 2027-01-02, 2027-01-31, 56
home weekends for 4 weeks                         Home, 2026-12-26, 2027-01-17, 56
home christmas eve                                ? christmas eve
zu hause 3. bis 17. januar                        ? zu hause 3. bis 17. januar
home 3 to 17 January 27                           ? 27
home 3 to 17 January '28                          ? '28
home jan 3-17, 2028                               Home, 2028-01-03, 2028-01-17
home 3-17 January, 2028                           Home, 2028-01-03, 2028-01-17
"""

# It is Tuesday, 29 December 2026.
OF_THE_SECOND_READER = """
In August I am away for three weeks               from when
every monday home                                 Home, 2027-01-04, always, 0
home every monday from now on                     Home, 2027-01-04, always, 0
home every monday from 1 march                    Home, 2027-03-01, always, 0
home every monday from february                   Home, 2027-02-01, always, 0
home every monday in february                     Home, 2027-02-01, 2027-02-22, 0
home from february                                until when
home until april                                  ? april
studio 25 jan to 12 feb 11 to 19                  Studio, 2027-01-25, 2027-02-12, 11:00-19:00
parents from 14 january                           until when
home on 5 and 6 january                           ? 5
home 5, 7 and 9 january                           ? 5, 7
home thursday afternoon                           ? afternoon
holiday 3 weeks from 2 august                     new: holiday, 2027-08-02, 2027-08-22
lake house 28 december to 8 january               Lake house, 2026-12-28, 2027-01-08
From 14 to 28 January I am with my parents        Parents, 2027-01-14, 2027-01-28
Thursday I am at home, only until 14:00           Home, 2026-12-31, 2026-12-31, 00:00-14:00
studio 11-19 mon to fri for 3 weeks               Studio, 2026-12-29, 2027-01-18, 11:00-19:00, 01234
I am with my family 3 to 5 january                new: family, 2027-01-03, 2027-01-05
I’m at home tomorrow                              Home, 2026-12-30, 2026-12-30
Bed and Breakfast 3 to 5 march                    new: Bed and Breakfast, 2027-03-03, 2027-03-05
studio mon, tue and wed 9 to 5                    Studio, 2026-12-29, 2027-01-04, 09:00-17:00, 012
studio every tuesday 10-12 in march               Studio, 2027-03-02, 2027-03-30, 10:00-12:00, 1
studio tuesdays and thursdays from 11             Studio, 2026-12-29, always, 11:00-24:00, 13
home always from 4 january                        Home, 2027-01-04, always
home 4 january 11 to 19                           Home, 2027-01-04, 2027-01-04, 11:00-19:00
home december 28                                  ? december 28
"""
IN_SHORT = {"two places": TWO_PLACES, "when": WHEN, "until when": UNTIL_WHEN, "from when": FROM_WHEN}


def _in_words(found):
    if found["problem"]:
        return "? " + found["problem"].removeprefix("? ").removeprefix("I do not understand: ")
    place = "away" if found["is_no_place"] else found["place"] or f"new: {found['new_place']}"
    last = "always" if found["always"] else found["last"]
    parts = (place, found["first"], last, "-".join(found["hours"] or []), "".join(map(str, found["weekdays"] or [])))
    return ", ".join(filter(None, parts))


class Lines(unittest.TestCase):
    def check(self, lines, now, names):
        places = [{"id": name, "name": name} for name in names]
        for row in lines.strip().split("\n"):
            text, _, wanted = (part.strip() for part in row.partition("   "))
            with self.subTest(line=text):
                self.assertEqual(_in_words(quick_places.read(text, now, places)), IN_SHORT.get(wanted, wanted))

    def test_the_lines_of_the_first_reader(self):
        names = ("Home", "Office", "Studio 54", "May's house", "Office 2", "Sun Beach", "Friday Bar", "Second home")
        self.check(OF_THE_FIRST_READER, datetime(2026, 12, 23, 10), names)

    def test_the_lines_of_the_second_reader(self):
        self.check(OF_THE_SECOND_READER, datetime(2026, 12, 29, 10), ("Home", "Studio", "Lake house", "Parents"))

    def test_two_places_with_one_name(self):
        places = [{"id": "one", "name": "Home"}, {"id": "two", "name": "Home"}]
        found = quick_places.read("home tomorrow", datetime(2026, 12, 29, 10), places)
        self.assertEqual(found["problem"], "2 places have the name Home. Take the place from the list")

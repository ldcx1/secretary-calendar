"""Is a difference between two groups of cases real, or can chance alone give it?

A pattern of the page "Numbers" says that two things come together: "in the morning you do more of it". It is shown
only after it passed the checks of this file. It never says "because": two things that come together need not cause
each other."""

import math
from collections import Counter, defaultdict
from statistics import median
from typing import NamedTuple

CASES = 8  # on each side. With fewer cases, one strange day decides.
QUARTER = 0.25  # A smaller difference is no reason to change something.
CHANCE = 0.01  # Chance alone gives a difference that is shown in less than 1 of 100 trials.
CASES_OF_A_HALF = 3
CASES_OF_A_KIND = 3
ROUNDING = 1e-9


class Case(NamedTuple):
    """One case of a pattern, for example one focus round. `kind`: a case is only compared with cases of the same
    kind."""

    day: str
    value: float
    kind: object = None
    thing: object = None


def values_of(cases):
    return [case.value for case in cases]


def is_large(one, other, shares):
    """At least a quarter: 25 of 100 more for shares, else the smaller amount is at most three quarters of the larger
    one."""
    if shares:
        return abs(one - other) >= QUARTER - ROUNDING
    return max(one, other) > 0 and min(one, other) <= (1 - QUARTER) * max(one, other)


def middle_day(days):
    return sorted(days)[len(days) // 2]


def in_halves(cases, middle):
    """The cases before the day `middle`, and the ones from it on. So all cases of one day are in the same half."""
    return [case for case in cases if case.day < middle], [case for case in cases if case.day >= middle]


def older_and_newer(group, others):
    middle = middle_day([case.day for case in group + others])
    older, newer = in_halves(group, middle)
    older_others, newer_others = in_halves(others, middle)
    return [(older, older_others), (newer, newer_others)]


def differs(group, others, typical, shares=False, periods=None):
    """Are there enough cases, is the difference large, and does it point the same way in each period?"""
    if min(len(group), len(others)) < CASES:
        return False
    value, other_value = typical(values_of(group)), typical(values_of(others))
    if not is_large(value, other_value, shares):
        return False
    for part, other_part in periods or older_and_newer(group, others):
        if min(len(part), len(other_part)) < CASES_OF_A_HALF:
            return False
        if (typical(values_of(part)) - typical(values_of(other_part))) * (value - other_value) <= 0:
            return False
    return True


def is_clear(group, others, typical=median, tries=1, shares=False, periods=None):
    """Is the difference between two groups of cases large, steady and no work of chance?

    typical: the value that stands for a group. tries: how many pairs of groups a rule looks at, they share the 1 of
    100 trials. shares: the values are shares from 0 to 1. periods: pairs of groups in place of the older and the
    newer half."""
    if not differs(group, others, typical, shares, periods):
        return False
    return chance((values_of(group), values_of(others))) <= CHANCE / tries


def by_kind(cases):
    values = defaultdict(list)
    for case in cases:
        values[case.kind].append(case.value)
    return values


def fair(group, others, typical=median, tries=1, shares=False):
    """Compare only cases of the same kind: a round of one habit not with a round of another one, a full day of work
    not with an empty Sunday. Gives the cases of the kinds that both sides have, or two empty lists when their
    difference is not clear.

    The difference must also be there inside the kinds, after each kind gave away what all its cases have in
    common."""
    nothing = [], []
    ours, theirs = by_kind(group), by_kind(others)
    kinds = [kind for kind in ours if min(len(ours[kind]), len(theirs[kind])) >= CASES_OF_A_KIND]
    group = [case for case in group if case.kind in kinds]
    others = [case for case in others if case.kind in kinds]
    if not is_clear(group, others, typical, tries, shares):
        return nothing

    middle = {kind: (typical(ours[kind]) + typical(theirs[kind])) / 2 for kind in kinds}
    level = typical(values_of(group + others))
    level_group = [case._replace(value=case.value - middle[case.kind] + level) for case in group]
    level_others = [case._replace(value=case.value - middle[case.kind] + level) for case in others]
    if not differs(level_group, level_others, typical, shares):
        return nothing
    if is_more(level_group, level_others, typical) != is_more(group, others, typical):
        return nothing
    if chance(*((ours[kind], theirs[kind]) for kind in kinds)) > CHANCE / tries:
        return nothing
    return group, others


def is_more(group, others, typical):
    return typical(values_of(group)) > typical(values_of(others))


def is_steady(cases, least, tries=1):
    """Do most cases lie on the same side of zero, by at least `least`? For a comparison of each case with its own
    plan."""
    values = values_of(cases)
    if len(values) < CASES or abs(median(values)) < least:
        return False
    for half in in_halves(cases, middle_day([case.day for case in cases])):
        if len(half) < CASES_OF_A_HALF or median(values_of(half)) * median(values) <= 0:
            return False
    above = sum(value > 0 for value in values)
    below = sum(value < 0 for value in values)
    return chance_of_sides(above, below) <= CHANCE / tries


def chance(*pairs):
    """How often chance alone gives such a difference between two groups of values: 0 (never) to 1. Many pairs of
    groups, one for each kind of days, give one answer for all of them together (the test of van Elteren)."""
    distance = variance = half_step = 0
    for group, others in pairs:
        weight = 1 / (len(group) + len(others) + 1)
        surplus, spread = rank_surplus(group, others)
        distance += weight * surplus
        variance += weight**2 * spread
        half_step = max(half_step, weight / 2)
    if variance <= 0:
        return 1.0
    # Ranks go in steps, and the normal curve does not: so the distance is half a step shorter.
    return math.erfc(max(0, abs(distance) - half_step) / math.sqrt(2 * variance))


def rank_surplus(group, others):
    """How far the ranks of a group lie above their middle, and how far chance alone spreads them (the test of Mann
    and Whitney). Ranks, and not the values: so one very long day cannot decide."""
    in_group, in_all = Counter(group), Counter([*group, *others])
    size, total = len(group), len(group) + len(others)
    rank_sum = lower = ties = 0
    for value in sorted(in_all):
        same = in_all[value]
        rank = lower + (same + 1) / 2
        rank_sum += rank * in_group[value]
        ties += same**3 - same
        lower += same
    expected = size * (total + 1) / 2
    spread = size * (total - size) / 12 * (total + 1 - ties / (total * (total - 1)))
    return rank_sum - expected, spread


def chance_of_sides(above, below):
    """How often a coin gives such an uneven result, to the one side or to the other (the sign test)."""
    flips = above + below
    return 2 * sum(math.comb(flips, heads) for heads in range(max(above, below), flips + 1)) / 2**flips


def chance_of_hits(hits, trials, share):
    """How often chance alone gives so many hits or more, when each trial hits with the chance `share`."""
    return sum(
        math.comb(trials, count) * share**count * (1 - share) ** (trials - count) for count in range(hits, trials + 1)
    )


class Leader(NamedTuple):
    """The group that is the furthest above all other cases, with the cases that were compared."""

    name: object
    cases: list
    others: list
    value: float
    other_value: float


def find_leader(names, cases, name_of, typical, lead):
    """The group with the largest lead over all other cases, or None when no group is clearly above them.

    name_of(case): the group of a case. lead(value, other_value): how far the one is above the other."""
    sides = {
        name: ([case for case in cases if name_of(case) == name], [case for case in cases if name_of(case) != name])
        for name in names
    }
    ready = [name for name, (group, others) in sides.items() if min(len(group), len(others)) >= CASES]
    leaders = []
    for name in ready:
        group, others = fair(*sides[name], typical, len(ready))
        if group and is_more(group, others, typical):
            leaders.append(Leader(name, group, others, typical(values_of(group)), typical(values_of(others))))
    return max(leaders, key=lambda leader: lead(leader.value, leader.other_value), default=None)

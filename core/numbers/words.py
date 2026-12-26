"""How the page "Numbers" writes a length of time, a number and a day."""

WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def duration(minutes):
    """ "1 h 50 min": the same words as on the page."""
    hours, rest = divmod(int(minutes + 0.5), 60)
    if not hours:
        return f"{rest} min"
    return f"{hours} h {rest} min" if rest else f"{hours} h"


def one_decimal(value):
    """ "2.5", and "3" in place of "3.0"."""
    return f"{value:.1f}".removesuffix(".0")


def count(number, noun):
    return f"{number} {noun}" if number == 1 else f"{number} {noun}s"


def percent(share):
    return f"{round(100 * share)} %"


def day_and_month(day):
    return f"{day.day} {day:%B}"

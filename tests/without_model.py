"""A program around the calendar that has a board and talks, and no model of its own."""

from core import serve
from examples.small_host import SmallHost


class WithoutModel(SmallHost):
    model = None


if __name__ == "__main__":
    serve.main(WithoutModel())

"""The line of plain words that quick.py reads: each reader takes out what it understands, and the rest is the title."""

import re

TAKEN = "\0"
WORD_BEGINS = r"(?<![\w/:.-])"
WORD_ENDS = r"(?![\w:/-]|\.\d)"


def whole_words(pattern):
    """The pattern, but not in the middle of a word, a path or a number.
    (?a: because without it a pattern with an "i" also takes the "ı" of a Turkish word."""
    return re.compile(f"{WORD_BEGINS}(?a:{pattern}){WORD_ENDS}", re.IGNORECASE)


class Line:
    """`off`: words that must stay a part of the title."""

    def __init__(self, text, off):
        self.text = str(text)[:500]
        self.off = {words.lower() for words in off}
        self.pieces = []

    def take(self, kind, pattern, read):
        """Take out the first match for which `read` gives a value. Returns the value, or None without such a match."""
        for found in pattern.finditer(self.text):
            words = found[0].strip()
            if words.lower() in self.off:
                continue
            value = read(found)
            if value is None:
                continue
            begin, end = found.span()
            spaces_before = len(found[0]) - len(found[0].lstrip())
            self.pieces.append({"kind": kind, "text": words, "at": begin + spaces_before})
            # The same length, so that the next pieces have their place in the text of the person.
            self.text = self.text[:begin] + TAKEN * (end - begin) + self.text[end:]
            return value
        return None

    def pieces_left(self):
        """The words that no reader took, as they stand between the pieces that were taken."""
        return self.text.split(TAKEN)

    def rest(self):
        """The words that no reader took."""
        words = self.text.replace(TAKEN, " ").split()
        return " ".join(words).strip(" ,-") or None

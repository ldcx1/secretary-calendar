"""The head of a request: its first line and its headers, before the calendar looks at them.

Python takes 6 MB of headers from each connection, waits for them without an end, and leaves out what it cannot read. A
stranger can fill the memory with that, and a proxy can read such a request in another way than the calendar. So a head
has a size and a time here, and one that two programs can read in two ways is refused."""

import io
import re
import time

MOST_BYTES_OF_A_HEAD = 32_000
SECONDS_FOR_A_HEAD = 30
END_OF_A_HEAD = (b"\n\r\n", b"\n\n")
CLEAR_HEAD = re.compile(rb"[^\r\n\0]+\r?\n(?:[\w!#$%&'*+.^`|~-]+:[^\r\n\0]*\r?\n)*\r?\n")
CLEAR_LENGTH = re.compile(r"[0-9]{1,15}")
ONLY_ONE_TIME = (
    "Content-Length",
    "Host",
    "Origin",
    "Sec-Fetch-Site",
    "Authorization",
    "MCP-Protocol-Version",
    "Mcp-Method",
    "Mcp-Name",
)


class NotLetIn(Exception):
    def __init__(self, status, words, **headers):
        super().__init__(words)
        self.status = status
        self.headers = headers


class HeadPart:
    """A part of the Handler in serve.py."""

    def handle_one_request(self):
        try:
            self.head = self._read_head()
        except OSError:  # the line is lost, or the rest did not come in time
            self.close_connection = True
            return
        self.connection_file, self.rfile = self.rfile, io.BytesIO(self.head)
        try:
            super().handle_one_request()
        finally:
            self.rfile = self.connection_file

    def _read_head(self):
        """What came up to the empty line. A head that is too long is cut."""
        head = bytearray()
        until = None
        while len(head) <= MOST_BYTES_OF_A_HEAD and not head.endswith(END_OF_A_HEAD):
            waiting = self.rfile.peek()
            if not waiting:
                break
            until = until or time.monotonic() + SECONDS_FOR_A_HEAD
            if time.monotonic() > until:
                raise TimeoutError
            end_of_line = waiting.find(b"\n") + 1
            head += self.rfile.read(end_of_line or len(waiting))
        return bytes(head)

    def refuse_a_doubtful_head(self):
        """After such a head, nobody knows where the next request begins. So the connection ends."""
        if len(self.head) > MOST_BYTES_OF_A_HEAD:
            raise NotLetIn(431, f"the headers are larger than {MOST_BYTES_OF_A_HEAD:,} bytes", Connection="close")
        if not CLEAR_HEAD.fullmatch(self.head):
            raise NotLetIn(400, "a header is not valid", Connection="close")
        for name in ONLY_ONE_TIME:
            if len(self.headers.get_all(name, [])) > 1:
                raise NotLetIn(400, f"the header {name} stands there two times", Connection="close")
        if not CLEAR_LENGTH.fullmatch(self.headers.get("Content-Length", "0")):
            raise NotLetIn(400, "the header Content-Length is not a number", Connection="close")

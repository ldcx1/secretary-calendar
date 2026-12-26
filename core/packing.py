"""Answers for a slow line. The days of six weeks are 700 kB of JSON, and 30 kB when they are packed."""

import gzip

SMALLEST_TO_PACK = 1000  # bytes


def pack(body, accepted):
    """The body and the headers that belong to it. `accepted`: the header Accept-Encoding of the request."""
    if len(body) < SMALLEST_TO_PACK or "gzip" not in (accepted or ""):
        return body, {"Vary": "Accept-Encoding"}
    return gzip.compress(body, compresslevel=5), {"Vary": "Accept-Encoding", "Content-Encoding": "gzip"}

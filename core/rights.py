"""What another program may do. One table for the addresses of the API, and one for the tools of an agent.

A key (keys.py) has one of three rights, and each one has the ones before it. "person" is for the person alone: such an
address can send data out of the calendar, bring data in, give rights, or say yes to a proposal. An address that is in
no table is refused for each key, so a new one needs a line here (tests/test_rights.py)."""

from .clock import Wrong

RIGHTS = ("read", "propose", "write")
PERSON = "person"

OF_ADDRESS = {
    "GET /start": "read",
    "GET /range": "read",
    "GET /year": "read",
    "GET /week": "read",
    "GET /places": "read",
    "GET /places/words": "read",
    "GET /stay/{id}": "read",
    "GET /special": "read",
    "POST /special": "read",
    "GET /quick": "read",
    "POST /tasks": "read",
    "GET /item/{id}": "read",
    "GET /habits": "read",
    "GET /numbers/page": "read",
    "GET /numbers/behind": "read",
    "GET /numbers/week": "read",
    "POST /proposals": "propose",
    "GET /proposals": "propose",
    "GET /proposals/{id}": "propose",
    "POST /item": "write",
    "PATCH /item/{id}": "write",
    "POST /item/{id}/state": "write",
    "POST /item/{id}/step": "write",
    "POST /item/{id}/remove": "write",
    "POST /item/{id}/restore": "write",
    "POST /item/{id}/copy": "write",
    "POST /many": "write",
    "POST /order": "write",
    "PUT /habit": "write",
    "POST /habit/{id}/remove": "write",
    "POST /habit/{id}/day": "write",
    "PUT /places": "write",
    "PUT /week": "write",
    "PUT /stay": "write",
    "POST /stay/{id}/skip": "write",
    "POST /stay/{id}/always": "write",
    "POST /stay/{id}/remove": "write",
    "POST /focus": "write",
    "POST /focus/stop": "write",
    "POST /focus/add": "write",
    "POST /focus/{id}/remove": "write",
    "POST /proposals/{id}": PERSON,
    "POST /plan": PERSON,
    "POST /numbers/use": PERSON,
    "POST /numbers/time": PERSON,
    "POST /numbers/hide": PERSON,
    "POST /numbers/seen": PERSON,
    "PUT /talk": PERSON,
    "POST /talk/drop": PERSON,
    "GET /bin": PERSON,
    "POST /bin": PERSON,
    "GET /changes": PERSON,
    "POST /undo": PERSON,
    "PUT /settings": PERSON,
    "PUT /simple/{table}": PERSON,
    "POST /simple/{table}/remove": PERSON,
    "GET /reminders": PERSON,
    "POST /reminders": PERSON,
    "GET /google": PERSON,
    "POST /google": PERSON,
    "GET /feed": PERSON,
    "PUT /feed": PERSON,
    "POST /import/look": PERSON,
    "POST /import/run": PERSON,
    "GET /keys": PERSON,
    "POST /keys": PERSON,
    "POST /keys/{id}/remove": PERSON,
}

OF_TOOL = {
    "calendar_show": "read",
    "calendar_tasks": "read",
    "calendar_task": "read",
    "calendar_plan": "propose",
    "calendar_change": "propose",
    "calendar_undo": "write",
    "calendar_proposals": "propose",
}

ADDRESSES = [(address.partition(" ")[0], address.split("/")[1:], right) for address, right in OF_ADDRESS.items()]


class Refused(Wrong):
    """The key is good, and its right is too small."""


def has(right, needed):
    if right == PERSON:
        return True
    return needed in RIGHTS and RIGHTS.index(needed) <= RIGHTS.index(right)


def check_address(right, method, parts):
    if right == PERSON:
        return
    needed = _of_address(method, parts)
    if needed is None:
        raise LookupError(parts)
    _check(right, needed)


def check_tool(right, name):
    _check(right, OF_TOOL.get(name, "write"))


def _check(right, needed):
    if not has(right, needed):
        raise Refused(_words(right, needed))


def _of_address(method, parts):
    for known_method, pattern, right in ADDRESSES:
        if method == known_method and len(parts) == len(pattern) and all(map(_fits, pattern, parts)):
            return right
    return None


def _fits(word, part):
    return word.startswith("{") or word == part


def _words(right, needed):
    if needed == PERSON:
        return "only the person can do this, on the page of the calendar"
    return f'this needs the right "{needed}", and here is only the right "{right}"'

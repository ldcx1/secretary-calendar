"""Requests to other servers: a layer, a Matrix server or an ntfy server that you named in the settings.

An address in a private network (your router, another program on this machine, the metadata of a cloud) is refused,
unless you said for this address that it is your own."""

import contextlib
import http.client
import ipaddress
import queue
import socket
import ssl
import threading
import time
import urllib.parse

from .clock import Wrong

MOST_REDIRECTS = 3
REDIRECTS = (301, 302, 303, 307, 308)
MOST_BYTES = 4_000_000
PUBLIC_V6 = ipaddress.ip_network("2000::/3")  # Python counts more as public, for example fec0::1 and ::127.0.0.1.
HIDING_NETWORKS = [ipaddress.ip_network(network) for network in ("2002::/16", "2001::/32")]  # an address inside


def is_public(address):
    ip = ipaddress.ip_address(address.partition("%")[0])
    ip = getattr(ip, "ipv4_mapped", None) or ip
    if ip.version == 6 and (ip not in PUBLIC_V6 or any(ip in network for network in HIDING_NETWORKS)):
        return False
    return ip.is_global and not ip.is_multicast


def check(url):
    """The parts of an address that can stand in the settings. All others are Wrong."""
    text = str(url)
    try:
        parts = urllib.parse.urlsplit(text)
        is_web = parts.scheme in ("http", "https") and parts.hostname and parts.port != 0
    except ValueError:
        is_web = False
    is_one_word = text.isprintable() and " " not in text
    if not is_web or not is_one_word or parts.username or parts.password:
        raise Wrong("an address must start with http:// or https://, without a name or a password in it")
    return parts


class _Clock:
    """The time for a whole request. The timeout of a socket counts only for one read, so a server that sends one byte
    each second could hold us for days."""

    def __init__(self, seconds):
        self.ends = time.monotonic() + seconds

    def left(self):
        seconds = self.ends - time.monotonic()
        if seconds <= 0:
            raise TimeoutError
        return seconds

    @contextlib.contextmanager
    def ends_connection(self, sock):
        twin = sock.dup()  # TLS takes the first one away
        timer = threading.Timer(self.left(), _shut, (twin,))
        timer.daemon = True
        timer.start()
        try:
            yield
        finally:
            timer.cancel()
            twin.close()
            self.left()  # the time is over: an answer without a length looks complete then, and others look broken


def _shut(sock):
    with contextlib.suppress(OSError):  # it is closed already
        sock.shutdown(socket.SHUT_RDWR)


def ask(url, private=False, data=None, headers=None, timeout=8, method=None):
    """The bytes of the answer. Without a method it is a GET, or a POST when there is data.

    `private`: the server of this address can be in a private network, but not another one that it leads to.
    `timeout`: the seconds for all of it."""
    clock = _Clock(timeout)
    method = method or ("GET" if data is None else "POST")
    named = check(url)
    for _ in range(MOST_REDIRECTS + 1):
        parts = check(url)
        sock = _connect(parts, private and _is_same_server(named, parts), clock)
        try:
            with clock.ends_connection(sock), contextlib.closing(_link(parts, sock)) as link:
                path = urllib.parse.urlunsplit(("", "", parts.path or "/", parts.query, ""))
                link.request(method, path, body=data, headers={"User-Agent": "calendar", **(headers or {})})
                answer = link.getresponse()
                leads_on = answer.status in REDIRECTS and answer.getheader("Location")
                if not leads_on or data is not None:
                    return _body_of(answer)
                url = _next_address(url, answer.getheader("Location"))
                headers = None  # the token in them is only for the first server
        except http.client.HTTPException as problem:
            raise OSError(type(problem).__name__) from None
    raise Wrong("this address leads to another one too many times")


def _is_same_server(named, parts):
    """Another port can be another program of this machine. A server that leads to its own https is the same one."""
    is_its_https = parts.scheme == "https" and _port_of(parts) == 443
    return parts.hostname == named.hostname and (is_its_https or _port_of(parts) == _port_of(named))


def _port_of(parts):
    return parts.port or (443 if parts.scheme == "https" else 80)


def _connect(parts, private, clock):
    """The connection to the address that was checked. A second look-up of the name could give another address."""
    port = _port_of(parts)
    addresses = [info[4] for info in _look_up(parts.hostname, port, clock)]
    if not private and not all(is_public(address[0]) for address in addresses):
        what_to_do = "Write this address into the settings, and say that it is your own"
        raise Wrong(f"{parts.netloc} is in a private network. {what_to_do}")
    problem = OSError("no address")
    for address in addresses:
        try:
            return socket.create_connection(address[:2], timeout=clock.left())
        except OSError as error:
            problem = error
    raise problem


def _look_up(name, port, clock):
    """Nobody can stop a question to a slow name server. So it is asked in a thread, and we go on without the answer."""
    answers = queue.SimpleQueue()

    def ask():
        try:
            answers.put(socket.getaddrinfo(name, port, type=socket.SOCK_STREAM))
        except Exception as error:
            answers.put(error)

    threading.Thread(target=ask, daemon=True).start()
    try:
        answer = answers.get(timeout=clock.left())
    except queue.Empty:
        raise TimeoutError from None
    if isinstance(answer, Exception):
        raise answer
    return answer


def _link(parts, sock):
    if parts.scheme == "http":
        link = http.client.HTTPConnection(parts.hostname, parts.port)
    else:
        sock = _with_tls(sock, parts.hostname)
        link = http.client.HTTPSConnection(parts.hostname, parts.port)
    link.sock = sock
    return link


def _with_tls(sock, hostname):
    try:
        return ssl.create_default_context().wrap_socket(sock, server_hostname=hostname)
    except OSError:
        sock.close()
        raise


def _next_address(url, location):
    to = urllib.parse.urljoin(url, location)
    if urllib.parse.urlsplit(url).scheme == "https" and not to.startswith("https:"):
        raise Wrong("this address leads to one without https")
    return to


def _body_of(answer):
    if not 200 <= answer.status < 300:
        raise OSError(f"the server answered {answer.status}")
    body = answer.read(MOST_BYTES + 1)
    if len(body) > MOST_BYTES:
        raise Wrong(f"the answer is larger than {MOST_BYTES // 1_000_000} MB")
    return body

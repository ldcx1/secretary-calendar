"""The small web server for one test, with a password."""

import contextlib
import http.client
import io
import json
import socket
import threading

from core import keys, mcp
from core.serve import Server, hash_of
from tests.base import Case


class Web(Case):
    def setUp(self):
        super().setUp()
        (self.folder / "password").write_text(hash_of("a long password"))
        self.server = Server(("127.0.0.1", 0), self.folder)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        super().tearDown()

    def ask(self, method, path, body=None, **headers):
        """(status, body, headers) of the answer. Sec_Fetch_Site is the header Sec-Fetch-Site."""
        text = json.dumps(body) if body is not None else None
        headers = {name.replace("_", "-"): value for name, value in headers.items()}
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=10)
        with contextlib.closing(connection):
            connection.request(method, path, text, {"Content-Type": "application/json", **headers})
            answer = connection.getresponse()
            return answer.status, answer.read(), answer.headers

    def status(self, method, path, body=None, **headers):
        return self.ask(method, path, body, **headers)[0]

    def log(self):
        return contextlib.redirect_stderr(io.StringIO())

    def post_text(self, path, body, site="same-origin", length=None):
        """A POST as a browser sends it, from our page or from another site."""
        lines = [
            f"POST {path} HTTP/1.1",
            f"Host: 127.0.0.1:{self.server.server_port}",
            f"Sec-Fetch-Site: {site}",
            "Content-Type: application/json",
            length or f"Content-Length: {len(body)}",
        ]
        return "\r\n".join(lines) + "\r\n\r\n" + body

    def send(self, text):
        """Send it on one connection, and give back all that comes. The server can refuse and close before the end."""
        with socket.create_connection(self.server.server_address, timeout=5) as connection:
            connection.sendall(text.encode())
            with contextlib.suppress(OSError):
                connection.shutdown(socket.SHUT_WR)
            return b"".join(iter(lambda: connection.recv(65536), b""))

    def cookie(self):
        return {"Cookie": f"calendar={self.server.cookie()}"}

    def key(self, right, name=None):
        """A new key, as the header of a request."""
        return {"Authorization": f"Bearer {keys.make(self.cal, name or right, right)['key']}"}

    def mcp(self, right, method, **params):
        """The result of one message to /mcp, with the key of this right in `self.keys`."""
        meta = {f"{mcp.META}protocolVersion": mcp.NEWEST, f"{mcp.META}clientCapabilities": {}}
        message = {"jsonrpc": "2.0", "id": 1, "method": method, "params": {**params, "_meta": meta}}
        headers = {"MCP_Protocol_Version": mcp.NEWEST, "Mcp_Method": method}
        if "name" in params:
            headers["Mcp_Name"] = params["name"]
        return json.loads(self.ask("POST", "/mcp", message, **headers, **self.keys[right])[1])["result"]

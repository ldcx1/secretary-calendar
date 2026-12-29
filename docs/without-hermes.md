# Without Hermes

The same calendar runs as a small web app. [The README](../README.md#without-hermes) starts it with an invented example. For your own
days it needs a password and a folder for the data:

```bash
python3 -m core.serve --data ~/calendar-data --set-password
python3 -m core.serve --data ~/calendar-data
```

Open `http://127.0.0.1:9100`. Ctrl C stops it. To have it always, start the second command with the computer, for example as a service.

- **"Assign" and "Discuss"** are not there: they need [a program around the calendar](host.md) that has a model.
- **[A script](keys.md) and [an AI over MCP](mcp.md)** can use this server, with a key.
- **The copy in Google** needs the option `--google`, and the sign-in of [its page](google.md).
- **All options:** `python3 -m core.serve --help`.
- **Upgrade:** `git pull`, then `bash web/build.sh`, then start it again. [Your data](data.md) says how you make a backup.

## Open it from another device

The server speaks HTTP and answers only on this computer. Put a proxy with HTTPS before it. For nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:9100;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 25m;
}
```

The two headers must be there: with them the server knows its own address and that the line is HTTPS. The last line lets the import of a
large file through: without it, nginx refuses each file above 1 MB.

**Give the calendar a host name of its own,** for example `calendar.home.example`. Two other ways work too, but then a neighbour can get in:

- **Another port of a host name that has more programs** (`home.example:9100`). A browser sends the cookie of the sign-in to each port of the
  name. So each program there can take it, and read and change your calendar.
- **A path of another site** (`https://home.example/calendar/`). Then each other page of that site can read and change your calendar.

"Sign out" in the menu "More" ends the session of this browser, in all its tabs. A new password ends all sessions. Each wrong password is
a line in the output of the program.

# The website

`website/` is the page that shows the calendar, with a demo. It becomes one folder with files, `website/out`, for each web server.

```bash
website/build.sh --show        # build it and look at it. It needs only Docker
tests/run.sh website           # its tests
```

The demo is the real `core/` in Python for the browser ([Pyodide](https://pyodide.org)), with the invented example. It has no
server: all of it stays in the browser, and a new load brings the example back. The website and the calendar come from the same
files, and a test compares them.

## Your links

`website/links.js` has the three things that only you know: the place of the code on GitHub, your name at Buy Me a Coffee, and a host
name of your own. A link without a value is not shown. After a change:

1. Run `website/build.sh`. It writes the links into `README.md`, `docs/agents.md` and `.github/FUNDING.yml` too. The commands that fetch
   the code get its address.
2. Commit the four files.

## Publish it on GitHub Pages

1. On GitHub: **Settings, Pages, Source: GitHub Actions**.
2. **Actions, website, Run workflow.** After that, each push to `main` publishes it again.

`.github/workflows/website.yml` runs the tests of the website first. Its actions have a fixed commit.

**A host name of your own:** write it into `website/links.js` as `address`. Make a `CNAME` record from this name to
`<account>.github.io`. Then write the name into **Settings, Pages, Custom domain**, and switch on **Enforce HTTPS**.

**Another web server:** run `website/build.sh https://calendar.example.org`, and copy the content of `website/out` to it. For a wrong
address the server must send `404.html`.

## Change it

| Where | What |
|---|---|
| `website/pages/`, `website/look/` | The pages and their look. The colours come from `web/src/style/look.css` |
| `website/look/switch.js` | The button for light and dark, on the page and in the demo |
| `website/demo/` | `page.js` gives the page a door to `worker.js`, and `demo.py` answers there in place of the server |
| `website/pack.py`, `website/unused.txt` | What the demo needs of Python, as small as it can be |
| `website/pictures/` | Pictures of the real page |

New pictures, after a change of the look:

```bash
tests/run.sh website_pictures
cp tests/report/pictures/website/* website/pictures/
```

The first page loads at most 300 kB, and the demo about 6 MB after a press on its button. The tests hold both limits.

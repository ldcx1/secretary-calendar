# Report an error, propose a change

**An error.** Open an issue: what did you do, what did you see, and what should it be? Name the browser, and the version of Hermes, or
say that you run it without Hermes. A picture helps. Never add your `data.db`, a key or a token. The invented example is good to show
an error: [Without Hermes](docs/without-hermes.md) starts it.

**A fault in the security.** Do not open an issue: everybody can read it. [Security](SECURITY.md#report-a-fault) says what to do.

**A new function, or another look.** Open an issue before you write code. The calendar stays small, and not each good idea fits.

**A change of the code:**

1. [Work on it](docs/development.md) says where each thing is.
2. One pull request has one subject, and goes to the branch `next`. An error gets a test that fails without your repair.
3. Did you change `web/src/`? Then run `bash web/build.sh`, and commit `desktop/plugin.js` too: this is the file that Hermes loads.
4. `tests/run.sh` must be green. GitHub runs the same tests.

Your change gets the [MIT license](LICENSE) of the project.

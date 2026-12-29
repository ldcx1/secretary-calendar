# Your data

All of it is one SQLite file: `~/.hermes/plugin-data/secretary-calendar/data.db`. The settings page shows the full path. Without Hermes
it is in the folder that you gave with `--data`. It stays there when Hermes is down, when you upgrade, and when you remove the plugin.
The empty files `*.lock` beside it have no data: with them only one program sends the reminders, also when several have the calendar
open.

- **What it sends:** nothing, to nobody, until you switch it on. A model of your Hermes gets the text of a task when you
  press "Assign" or when an agent uses a tool. A layer, a Matrix server or an ntfy server is asked only if you write its
  address into the settings. Google gets a copy only after the switch and a sign-in.
- **Backup:** `hermes backup` has the file in it, also when Hermes runs. `hermes import` brings all of Hermes back, on this computer or on a
  new one. Stop Hermes before the import. For a copy of the calendar alone:

  ```bash
  cd ~/.hermes/plugin-data/secretary-calendar
  (umask 077; python3 -c 'import sqlite3 as s; s.connect("data.db").backup(s.connect("copy.db"))')
  ```

  Nobody else on this computer can read this copy. Keep it so when you move it: it has all of your days in it.

- **Restore a copy:** stop Hermes, or the server that you run without Hermes. Remove `data.db-wal` and `data.db-shm`, because they belong to
  the old file. Then put your copy in the place of `data.db`, and start again. The keys of other programs are the ones of that day: a key
  that you removed later works again. Look at **Settings, Programs**.
- **Upgrade:** Hermes looks one time a day for a new version, and installs it by itself. `hermes plugins update secretary-calendar` does it at once.
  Then start Hermes again, because a part of it can still use the old version. Start each other program with the calendar again too, for
  example one that uses [MCP](mcp.md). If the form of the data changes, the plugin first makes a copy: `data-before-2.db` is from before
  form 2.
- **Agents (profiles) with a plugin folder of their own:** each one gets the new version alone, maybe hours later. All of them use one calendar.
  So after a change of the form, an agent with the older version cannot open the data, and says so, until it has the new version too.
- **Back to an older version:** it does not open newer data, and says so. Restore the copy that the upgrade made. What you wrote
  after the upgrade is not in it. Then [stay on this version](#stay-on-one-version), or Hermes brings the newer one back within a day.
- **Remove:** `hermes plugins remove secretary-calendar`. The data stays. Delete the folder by hand if you do not want it.
- **The `data.db` of another person:** never open the calendar with it. Its settings can send reminders to a server of this person, with your token.

## Stay on one version

A new version is code of another person that starts on your computer without a question. There are two ways to decide the day yourself:

- **For all plugins of this Hermes:** `hermes plugins auto-update off`. A new version then comes only with `hermes plugins update`. Each
  profile has its own switch.
- **Only for the calendar:** install it with `--ref` and the number of a commit. Then it stays there. Hermes takes no name of a version in this
  place, but Git shows the number, 40 letters and digits. The address is the one of the install command in [the README](../README.md#install):

  ```text
  git ls-remote <address> v0.1.0
  hermes plugins install <address> --ref <number> --enable
  ```

  For a later version, do the same with its name, and add `--force`.

[SECURITY.md](../SECURITY.md) says who can call what, and what the plugin does not protect.

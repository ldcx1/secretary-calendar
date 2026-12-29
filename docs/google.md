# A copy in Google

The plugin can keep a copy of your calendar in a Google calendar of its own. Your phone then shows your days when this
machine is off. The iPhone shows a Google account in its own Calendar app: **Settings, Apps, Calendar, Calendar Accounts**.

**Read this first.** The titles, the times and the places of your entries go to Google. In the settings you choose for each
list: in the copy, only "Busy", or not in the copy. The details of a special day and a year of birth never go there.

You need a Google account and a file that lets this program ask it. You make the file one time, for you alone:

1. Open `https://console.cloud.google.com`. Make a project. Switch on the **Google Calendar API** for it.
2. Open **Google Auth platform**. As the user type take **Personal**, if Google offers it: then only your account can use it.
   If not: take **External**, and at **Audience** set the publishing status to **In production**. With "Testing" the access
   ends after 7 days. With "In production" Google shows a page that it did not check this app. The app is yours, so go on.
3. **Clients, Create client, Desktop app.** Download the JSON file.
4. Sign in, in a terminal on a machine with a browser:

```bash
cd ~/.hermes/plugins/secretary-calendar
python3 -m core.google login --client ~/Downloads/client.json \
  --data ~/.hermes/plugin-data/secretary-calendar
```

   Without Hermes: run it in the folder of the calendar, and give your own folder with `--data`.

5. Switch on **Settings, Google copy** in the calendar. The first copy comes in a few minutes.
6. Delete the JSON file from step 3. The key file `google-token` in the folder of the data has all that the program needs, also
   for a new sign-in.

- **What comes back:** a new time, a new title, a delete and a new event from the phone. When both sides changed, the version
  here wins. All of it is in "Changes" with an undo, and a delete goes to the bin. You can switch the way back off.
- **The place and the text of a new event** go into its note here. When you change them later in Google, they do not come back.
  The copy keeps 30 days back: after that, only the calendar has the entry.
- **When a lot disappears in Google at one time,** nothing is removed here. The calendar asks you first.
- **Your places** are lines at the top of the days, and do not make you busy. A trip is one long line with its name, or "Away". A change of them in Google does
  not come back.
- **A repeat** is one event for each day in Google, from 30 days back to 180 days ahead. So make a repeat here, not in Google.
  A new event with a repeat stays only in Google. When you give a repeat to an event that is here too, Google loses this repeat
  in the next round, and "Changes" says so.
- **Hermes on another machine, without a browser:** sign in on your laptop with `--token FILE`, and copy the file.
- **Hermes without internet:** run `python3 -m core.google run` in another place on the same data, or `once` from a timer.
  It needs only `oauth2.googleapis.com` and `www.googleapis.com`.
- **When the access has ended,** for example after six months without use: sign in again with the command of step 4. Give the old
  key file with `--client`: Google shows the secret of a client only one time.
- **End it:** `python3 -m core.google logout --data ...` ends the access and removes the key. Delete the calendar in Google by
  hand.

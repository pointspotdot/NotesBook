# Troubleshooting

## NotesBook isn't running (no tray icon)

Open **NotesBook settings** from the Start menu: it starts NotesBook in the background, as at login, with its tray
icon, then opens the settings window. NotesBook also starts by itself the next time you log in.

If the tray icon still doesn't appear, check the overflow menu (the `^` next to the clock) first: Windows 11 puts new
icons there, and the icon is off if you unticked **Tray icon** on the General screen. If NotesBook doesn't start, a
message says so and where the log is: the log's last lines say why.

From a clone of the repository, `npm run startup:install` adds the same Start menu entry. `npm run startup:status`
says whether NotesBook runs, and `npm run startup:start` starts it.

If NotesBook had stopped without you quitting it, its next start says so in the log (the **Log** screen): "The
previous run ... ended without stopping", with when it was last seen. Something ended the process from outside, where
it couldn't log why; a Windows shutdown or restart is only noted, not warned about. A common cause: NotesBook was
started from a terminal inside another program (an editor, an AI app), and that program ended it when it closed or
updated itself. `npm run startup:start` avoids this: with the login shortcut installed, it has Explorer open the
shortcut, so Windows starts NotesBook as at login. If it keeps happening, open an issue with those lines.

## The tray icon is red and says "not answering"

NotesBook is running but didn't answer within 2 seconds, so the tray asks again only after 30 seconds (asking all the
time would freeze its menu). It usually comes back by itself, after a long refresh or after the PC wakes up. If it
stays for more than a few minutes, sign out of Windows and in again: NotesBook starts again at login. From a clone,
`npm run startup:stop` stops it, or says which process to end if it doesn't answer.

## When notes reach the phone, and the phone's files reach the PC

With Syncthing (the default **Vault sync**), the vault syncs directly between the PC and the phone, whether Obsidian
is open or not, within seconds of a change, but only while both are on and connected. If something hasn't arrived,
check that Syncthing runs on both, and that each lists the other as connected.

With the Git plugin, the vault syncs through an Obsidian plugin, which works **only while Obsidian is open**:

- Notes NotesBook writes on the PC (today's note and its agenda, event notes, mirror notes, habits) reach the
  phone only **while Obsidian is running on the PC**. The settings page's Phone section says whether it is.
- The phone app's files (steps, workouts, its status) reach the PC only **after you open Obsidian on the phone**,
  and then while Obsidian runs on the PC.
- A tick made on the phone reaches the PC the same way, and is sent to Google at the next refresh after that.

So if something hasn't arrived: open Obsidian on the side that has it, wait for the plugin to sync, then open
Obsidian on the other side.

## The tray icon is amber

Something needs your attention. Hover over the icon to see the most urgent item, right-click it for the list, or open
today's note: the line at the top of its agenda lists the warnings. The most common:

- **An account must sign in again, or is missing a permission:** right-click the icon → **Accounts** →
  **<account>: Sign in** (or **Grant permission**). See [Google setup](google-setup.md), "Signing in again".
- **A tick couldn't be sent to Google:** usually no internet for a moment; it's sent at the next refresh.
- **No connection to Google since a given time:** no internet, or Google failing. The agenda keeps the events and
  tasks it had (ticking still works: the ticks wait), and the projects stay up to date. NotesBook tries again after
  1, 2, 4… minutes, up to the usual interval, and the line goes once Google answers.
- **A conflict copy** (see below).
- **A template, folder or target is missing:** open **Settings** → **Vault check**, which says how to fix each.
- **The last refresh failed:** the log says why (**Settings → Advanced → Log**, or right-click the icon → **Open log**).

## The phone app says the vault has no NotesBook.json, or no folder

The phone app finds its folder through `NotesBook.json` at the vault root, which the service on the PC writes
(from Folders and notes → Phone app). If the app says it's missing, check that the service is running, that the file is
in the vault folder on the PC, and that it reached the phone (open Obsidian on the PC, then on the phone). If the app
names a folder that doesn't exist, create it in the vault (see below), or change the phone folder under
**Folders and notes** on the PC.

## Empty folders don't appear on the phone

Some syncs carry files, not empty folders, so a new empty folder on the PC may not exist on the phone yet. This matters
for folders the phone needs, like the phone app's folder (`Health/Phone` by default): the phone app refuses a vault
without it. Put a note in the folder on the PC (or create the folder in Obsidian on the phone), and let it sync on both sides.

## Conflict copies

When a note changes on both sides before they sync, the sync keeps both: the second as a copy, like
`2026-12-01.sync-conflict-20261201-142501-ABCDEFG.md` (Syncthing) or `2026-12-01-DESKTOP-ABC123.md` (some cloud
services). NotesBook joins a copy with its note by itself (a daily note's always, any other note's with Syncthing), at the next refresh, and moves the copy out of
the vault, to the conflict-copies folder in its state folder. The ones it can't join, because both sides changed the same
line, it leaves, and lists them in the agenda's status line. Other notes named after the day, like `2026-12-01 Dentist.md`,
aren't copies.

To fix one that's listed: open both, copy anything you want from the copy into the note, then delete the copy. Fewer conflicts: edit
on one side at a time when you can, and let it sync before switching.

## The phone app's files haven't reached the PC

The phone app rewrites its status file every time it runs, and with background sync on it runs every few hours. So
when none of its files in the vault on the PC has changed for more than 6 hours (adjustable under Notifications), the
settings page's Phone section warns: the files are most likely still on the phone. To fix: in the NotesBook app on
the phone, tap **Open Home**, and check in Syncthing, on the phone and on the PC, that the two are connected. With Git and the Advanced URI plugin,
Open Home runs **Commit-and-sync**; without it, run **Commit-and-sync** from the command palette.

The files take a few minutes to arrive (with Git, only while Obsidian runs on the PC); then click **Check again**. If
nothing changes, the app itself didn't run: open it on the phone, and see the next section.

Why it happens: Syncthing sends them only while both devices are on, and only when Android lets it run in the
background: set Syncthing-Fork's battery use to **Unrestricted**, and check whether it's set to run only on Wi-Fi or
while charging. The sync plugins on the phone don't notice files written from
outside Obsidian, as the NotesBook app's are: Git sends them only when it runs. So that you don't have to remember:

- With Git, install the **Advanced URI** plugin in Obsidian on the phone: the app's **Open Home** then also sends the files
  (**Vault sync** on the General screen says how).
- With Git or another sync that needs Obsidian open, turn on **Remind me to send files to the PC** in the app: after
  a background sync that changed the files, a notification does the same as Open Home when you tap it. With Syncthing
  the app hides it: there's nothing to send by hand. With the NotesBook widget on the home screen, its status line
  says it instead (**Not on the PC yet · tap ↗ to send it**).

See [Phone app](phone-app.md).

## The phone app doesn't sync in the background

The settings page's Phone section shows when the app last synced, and warns after 12 hours (adjustable under
Notifications). Check, on the phone:

1. Open the app: its screen says whether background sync is on. If it says "When the app opens", Health Connect on
   that phone can't be read in the background: the app syncs when you open it. "Needs permission": tap **Health
   Connect permissions** and allow access in the background.
2. **Health Connect → App permissions → NotesBook:** steps, exercise and access in the background allowed.
3. **Battery: Unrestricted**, and on Samsung, NotesBook in **Never sleeping apps** (see
   [Phone app](phone-app.md)).
4. Then open Obsidian on the phone, so the files reach the PC.

## The settings open in the browser, not in their own window

The settings window needs the WebView2 Runtime, which is part of Windows 11 and of Microsoft Edge. Without it, or if
your organization blocks it, the settings open in your browser instead. Install the Evergreen WebView2 Runtime from
Microsoft (search for "WebView2 Runtime download"), then open **Settings** again.

Running NotesBook from a clone of the repository, the window also needs the WebView2 SDK: `npm run webview2`.

## The settings window opened behind other windows

Opening **Settings** again brings the open window forward, on the screen you asked for. Windows sometimes keeps
another program in front, and only makes NotesBook's taskbar button flash: click it.

## The settings page says the link has expired

The link from the tray works once and only for a minute, and a session ends after 8 hours without use or when the
service restarts. NotesBook's own window then connects again by itself, and what you were writing stays. If
the message stays, right-click the tray icon → **Settings** again. In a browser, choose **Remember the browser** in
**Settings → Appearance** and use the address it gives: there the notebook doesn't expire.

## The settings page doesn't list my calendars

The account shows **Missing permission** on the Google screen: click **Grant permission** (see
[Google setup](google-setup.md), "Signing in again"). Until then, only the calendars
already in the settings are shown.

## Google refuses to sign in a new account ("Access blocked")

While the Google app is in Testing, only its test users can sign in. Add the account in Google Cloud →
**Audience → Test users**, then **Sign in** again (see [Google setup](google-setup.md), "Adding another Google
account").

## An account's tasks aren't in the agenda

Its **Tasks** switch is off (settings page → Tasks). With it off, its lists aren't read and ticks of its tasks
aren't sent; a tick made meanwhile is sent once Tasks are on again (within the last 14 days).

## My Linear issues aren't in the agenda

The agenda only has those assigned to you that are in progress, or due today or earlier. If those are missing too, look at
**Settings → Accounts → Linear**: when Linear refused the key, make a new one there. See
[Linear](linear.md#when-something-goes-wrong).

## Every account must sign in again after going back to an older version

Versions after 0.2.0 keep the sign-ins encrypted by Windows for your user. Version 0.2.0 and older can't read
them, so its accounts show **Sign in needed**: sign in again, or install the current version, which still reads them.
The same happens when the sign-ins come from another Windows user or PC (a backup, say): only the user who signed in
can read them there.

## After a `git pull`, nothing changed

Running NotesBook from a clone, the running copy keeps the code it started with. Within a minute of the pull, the
tray icon offers **Restart NotesBook (updated)** (right-click it), with a notification; or run
`npm run startup:stop`, then `npm run startup:start`.

## Every week an account must sign in again

The Google app is in Testing, where Google ends each sign-in after 7 days. You can leave it so and sign in every week,
or publish it to stop that (see [Google setup](google-setup.md), step 5).

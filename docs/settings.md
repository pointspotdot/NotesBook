# The settings page

Right-click the tray icon → **Settings**, or use **NotesBook settings** in the Start menu (which also starts
NotesBook if it isn't running). The settings open in a window of their own, served by NotesBook on this PC only.
Like Obsidian's own settings, it has a sidebar of screens. Alt+Left goes back, and F5 reloads.

### The settings window

The window uses Microsoft's WebView2, the engine of Microsoft Edge, which comes with Windows and is kept up to date by
Windows Update. It's kept apart from your browser:

- **Its own private profile.** It shares no cookies, history, saved passwords or extensions with your browser, and
  your browser's extensions can't see your settings. It doesn't fill in or save passwords or forms.
- **Only NotesBook's page.** It shows nothing but NotesBook's own page on this PC. Any other link (a help page on
  GitHub, a release) opens in your browser, and links to your notes open Obsidian. Google's sign-in opens in your
  browser too, as Google expects.
- **One window.** **Settings** again brings the open window to the front, on the screen you asked for (if Windows
  keeps another program in front, NotesBook's taskbar button flashes).
- **Where you left it.** It opens with the size and in the place it had, also on a second screen, and maximized if it
  was. When that screen isn't there, it opens in the middle.

If WebView2 is missing (it's part of Windows 11 and of Microsoft Edge), the settings open in your browser instead, as
a tab. If you like the browser better, choose it in **Settings → Appearance**, under **Open it in**: from then on,
NotesBook opens there.

### An address of its own in the browser

The link the icon opens changes each time NotesBook starts, so it can't be kept. For one that can, choose **Remember the
browser** in **Settings → Appearance**. The notebook opens in your browser at `http://notesbook.localhost`, and you can
make that a bookmark, the browser's home page, or a link in a note of yours in Obsidian. Nothing is set up in Windows.

- **Another browser:** open the address in it and it says how to get in. To remember it, open the notebook there from the
  icon, with **Open it in** on **The browser** and that browser as the one Windows uses, and choose the button again.
- **With a number at the end:** when another program already uses the usual place, the address is
  `http://notesbook.localhost:31130`. Keep the one the screen shows.
- **Who can open it:** anyone who uses that browser in your Windows account, without the icon. On a PC you share, don't
  turn it on: while NotesBook is stopped, another program on the PC could take its address.
- **To turn it off:** **Forget the browsers**, in the same place. One not used for 400 days is forgotten by itself.

It only works while NotesBook is running: right after the PC starts, it may take a few seconds.

### Only as a service, with Obsidian

If you read and write your notes in Obsidian, NotesBook can stay behind it. In **Settings → Appearance**, under **Use
it**, choose **Only as a service, with Obsidian**:

- NotesBook goes on syncing, filling in the day and sending notifications, as before.
- Its window has only the Settings, without the notebook's sections. A link to a note opens Obsidian.
- A double-click on the icon by the clock, or **NotesBook** in the Start menu, opens Obsidian. With the right button
  there are also **Open today's note** and **Settings**.
- Notifications open the note in Obsidian.

Choose **As my notebook** there to have the notebook back, as you left it. The phone app stays as it is. On a PC without
Obsidian, the Settings open instead.

## In the notebook

With the notebook on, as the installer leaves it, the settings are in **More**, at the bottom of the sections, by subject. The screens described
below are the same, in these places:

- **Settings → Start**: how things are, what needs you and the version, with **Overview** and **Getting started**.
- **Settings → Appearance**: the language, the theme, how you use NotesBook, the sections and the templates.
- **Settings → Accounts**: what NotesBook connects to: **Google**, with its accounts, **Calendars** and
  **Tasks** inside, and **Linear**.
- **Settings → Obsidian**: what is missing for Obsidian to open the same notes, and the **Vault check**.
- **Settings → Habits**, **Settings → Weekly review**, **Settings → Notifications** and **Settings → Phone**.
- **Settings → Advanced**: folders and notes, the media apps, General, moving to another PC and the log.
- **Settings → Help**: the questions and these guides.

The box at the top looks for a setting by its name, or by another word for it, and in the help too. **About this screen**, at
the top of a screen, has its explanation. The notebook's own page **Today** takes the place of the Today screen below.

## The screens

- **Getting started:** what's left to set up, in order (see [Getting started](getting-started.md)).
- **Today:** the day at a glance: your habits, today's events and tasks, the projects and media in progress, and links
  to the notes of the day, the week and the month (they open in Obsidian). It only shows the day: tick tasks and fill
  in habits in today's note, and they show here within a minute. Events and tasks come from the last refresh, whose
  time is at the bottom; after NotesBook starts, they show once it has read Google. **Today** in the tray menu opens it.
- **Overview:** each account's state, the last refresh and anything that needs attention, the phone's last sync, the
  vault check's count, and the version (this PC's, and the phone app's once it's in use), with **Update now** when
  there's a new one, and a note when a newer phone app is out. Each item links to the screen
  where it's fixed.
- **Google:** a table of the Google accounts, one row each (its name and email, its state, when its sign-in
  expires, and a link to its Tasks), with the one action that makes sense:
  - **Connected:** when its sign-in expires (while the Google app is in Testing), and **Disconnect** (revokes and
    deletes its sign-in, keeps its settings).
  - **Missing permission:** **Grant permission** signs in again to add it.
  - **Sign in needed** (expired or revoked): **Sign in**.

  **Add account** and **Remove account**: see [Google setup](google-setup.md), "Adding another Google account".
- **Calendars:** every calendar, under its account's heading (its email and a summary; click it to fold the account):
  shown in the agenda or not, the name shown (NotesBook's own: the calendar keeps its name in Google), and what its events do
  in the vault (no notes, the inbox, or a folder; one note per series or per occurrence). **Title rules**, written as sentences ("If the title contains *Book Club* → notes in *Clubs/Book Club*"), send some
  events elsewhere: **+ Title rule** under a calendar adds one, and the first that matches wins; and **Preview the next 14 days** shows where each upcoming event would get its note. See [How
  NotesBook works](how-it-works.md).
  At the top, **Appointments** is the calendar the health section's appointments go to, and the prefix of their events:
  see [Appointments in the calendar](how-it-works.md#appointments-in-the-calendar). With the cycle on, **Period** is the
  calendar its days are in, and the title of their events: see [The period in the calendar](how-it-works.md#the-period-in-the-calendar).
  **Workouts** is the calendar your workouts go to: see [Workouts in the calendar](how-it-works.md#workouts-in-the-calendar).
- **Tasks:** under each account's heading (which folds, as on Calendars), its **Tasks** switch and its task lists: synced or not, the tag (`#gtask/<tag>`), the note,
  and whether it repeats. With Tasks off, the account's tasks aren't in the agenda and nothing is sent to its lists.
  **Sync new lists** syncs the lists made in that account later, as they appear, each with a tag and a mirror note
  from its name (for an account where another tool makes a list per topic, for example). Turning it on ticks the
  lists that are there now; untick any you want to leave out, and they stay out. Renaming a list in Google later
  doesn't change its tag or note.
- **Linear:** a personal API key, so your Linear issues are listed in the agenda, and **A note for each issue**, which
  makes their notes and board (see [Linear](linear.md)).
- **Folders and notes:** where things are in the vault, in groups that fold (each one's line says what's set, or Off;
  a group with a warning opens and shows how many): see [Vault roles and habits](vault-roles-and-habits.md).
- **Habits:** your habits, one line each (its type, where its value comes from and when it's done); click one to edit
  it. See [Vault roles and habits](vault-roles-and-habits.md).
- **Media apps:** your profiles on media apps (books, films, series, games, music), listed in the media hub: one line each,
  with **Open ↗** to check the address. The usual apps (StoryGraph, Letterboxd, Serializd…) are a click away: finish
  their address with your user name.
- **Notifications:** which kinds of "needs attention" show (on the tray icon and its menu, the Overview and the phone
  app), in groups that fold, as on Folders and notes: broken (red), to do (amber) and ready (blue), each one's line saying
  how many are shown. A kind's own setting is in its row (the phone's two thresholds, a streak at risk's days and
  time, the daily update check). The last
  group is the tray's Windows notifications and the morning summary.
- **General:** the vault folder, its **Backup** (see A backup of the vault, below), the language of what NotesBook writes, the refresh interval, the tray icon,
  **Vault sync** and its **Sync now command** (how the vault reaches the phone: see [Phone app](phone-app.md)), the APK
  folder, and the Google OAuth client (the secret shows **set** or **not set**; it can be replaced, never shown). Below
  them, **Export settings** and **Import settings** (see Moving to another PC, below), and the vault's Obsidian
  plugins with their settings, folded under a line that counts them.
- **Vault check:** ✅, ⚠️ and ℹ️ for Obsidian's plugins and settings and the notes and folders NotesBook needs (see
  [Obsidian settings](obsidian-settings.md)). The totals are at the top; in each group, what needs something comes
  first and the checks that are fine are folded. Each ⚠️ says how to fix it, and **Fix** or **Fix all** handles what
  can be done safely (see below).
- **Phone:** three cards, each with a pill saying how it is: the **phone app** (its last sync, whether its files are
  reaching this PC, its version; until it has synced once, the steps to set it up), **Obsidian on this PC** (the
  service's notes reach the phone only while it's open, with a sync plugin; while it's closed, **Open Obsidian** opens
  it), and **the app** (the latest release's QR code, and **Copy the app**, which copies the one built on this PC to
  the APK folder).
- **Log:** the end of NotesBook's log (its last 500 lines) as a table of time, level and message, newest at the
  bottom, read again every 10 seconds while the screen is open. An error's details (a stack trace) are in its message.
  Each day starts with its own line, and each time the service started is marked START. Warnings and errors are
  highlighted. **All**, **Warnings and errors** and **Errors** (each with how many) choose what shows, the search box
  finds a word, the vault folder is shortened to ‹vault› (the whole line is in its tooltip), and **Open log file**
  opens the whole file. See The log, below.
- **Help:** these guides, with their sections beside them (**On this page**, on a wide enough window) and a search
  through all of them: a result opens its guide at its section.

![The Habits screen](images/habits.png)

**Theme:** in **Settings → Appearance** with the notebook, or at the bottom of the sidebar without it: **System** (follows Windows), **Light** or **Dark**.

**The guide beside the screen:** in a wide window (maximized, say), each screen shows on its right what it does and
the questions about it from these guides, like why calendars aren't listed on Calendars. Click a question to open it.

**Saving:** each screen with settings has its own **Save**, for that screen only. Each problem is shown next to its
field. The previous settings are kept as `config.json.bak`, and the service uses the new ones at its next refresh. If
the same settings were changed elsewhere since the page opened, saving is refused: reload the page. Leaving a screen
with unsaved changes asks first.

**Safety:** the page is served on `127.0.0.1` only, never on the network. The link from the tray works once, for a
minute, and becomes a session cookie; requests from other websites or without that session are refused. A browser you
chose to remember has a cookie that lasts, and NotesBook keeps only its fingerprint (SHA-256). The OAuth
client secret is never sent to the page, except inside an export file when you tick **Include the Google OAuth client
secret**.

## The vault check and Fix

The vault check only reads. **Fix** shows exactly what it will add to which file, and changes nothing until you
confirm. Most fixes only add what's missing (properties at the end of a note's properties, a pair of markers with its
heading, a missing template or note). A few change a line NotesBook wrote before, such as a list that gained a column, and the
preview shows the line before and after. A fix never touches your own words or Obsidian's own
settings (`.obsidian`), keeps a copy of each file it changes in `%LOCALAPPDATA%\notesbook-os\backups`, and refuses if
the file changed since the preview. A property name with a colon typed into it (`"goal:"`) can't be
read, and its fix renames it, keeping the value.

## The tray icon

NotesBook shows its logo in the notification area while it runs, with a dot for the most urgent thing that needs you:

| Dot | Means |
|---|---|
| none | Running, nothing to see. |
| 🔵 blue | Something is ready, such as this week's review or a new version. |
| 🟠 amber | Something needs doing: an account to sign in, a warning in today's agenda, the phone's files not reaching this PC, something in the vault check. |
| 🔴 red | The last refresh failed, or the service stopped or isn't answering. |

Hovering shows when it last refreshed and the most urgent item. Right-click:

- **What needs attention**, one line each, at the top: clicking one opens its note in Obsidian or its screen on the
  settings page;
- **Today** (the day, in NotesBook's window), **Open Home**, **Refresh now**, **Open today's note** (double-clicking the icon does the same), **Open log**;
- **Accounts**, only when an account needs something: **<account>: Sign in** or **<account>: Grant permission**;
- **Settings**;
- **Restart NotesBook (updated)**, only when NotesBook's own files changed while it was running (a `git pull` in its
  folder, say): the running NotesBook is still the old version until it restarts. A notification says so once;
- **Quit**: stops NotesBook until you log in again, or until you open **NotesBook settings** from the Start menu,
  which starts it again.

**With the notebook on**, the menu is shorter, in the notebook's language, and opens everything there:

- one click on the icon, or **Open NotesBook**, brings the notebook forward as you left it, or opens it on Today;
- **New note in the inbox…** saves the note and opens nothing: a notification says where it is, and clicking it opens
  the note;
- **Restart NotesBook (updated)** is there when NotesBook changed while it was running;
- what needs attention, and the morning summary, open in the notebook;
- **Open Obsidian** opens the vault there, when this PC has Obsidian;
- the day's note and Home aren't in the menu, as Today has them, and the log is in **Settings → Advanced → Log**. **Open log**
  comes back while the service is stopped;
- **Quit (stops syncing)** stops NotesBook itself. Closing the notebook's window doesn't.

Each amber or red item shows a Windows notification once.

**The morning summary** (off unless you turn it on, under Notifications, with its time): once a day, a notification
with the day: whose birthday it is, how many events are on today and the first one, the tasks due today and overdue, and how many things need
attention. Clicking it opens today's note. It comes with the first refresh after its time, until noon (or for an hour,
when the time is 11:00 or later), so a PC turned on at 10:00 still gets it; one that's off all morning gets none that
day. It waits for a refresh that could read every account, so a sign-in problem doesn't make a busy day look empty.

**A streak at risk** (amber, on unless you turn it off, under Notifications): late in the day, a habit you've done
some days in a row and not yet today shows in the tray, like "Read: 12 days in a row, not done yet today", with a
notification; clicking it opens today's note. It's shown from 19:00 until midnight for streaks of 3 days or more (both
set in its row), once a day for each habit. The streak is the weekly review's, and "done" is the habit's own rule, from
the daily notes. A habit whose data only comes from the phone (steps, say) waits until the phone has synced that day,
so it isn't counted as not done just because today's data hasn't arrived. A habit with a weekly goal is at risk when
every day left in the week, today too, is needed to meet it, after one or more weeks that met it: "Craft: 4 weeks in a
row, 2 more days this week". A rest day (the habit's day off, or a daily note with `rest: true`) is never at risk, and
one not done before today doesn't break the streak. Sleep is never at risk either: by the evening, its night is over.

**Windows 11 puts new tray icons in the overflow menu** (the `^` next to the clock). To keep it visible: Settings →
Personalisation → Taskbar → **Other system tray icons** → turn it on (it's listed under **Windows PowerShell**, as the
tray icon is a PowerShell script). Or drag it from the overflow menu onto the taskbar.

To hide the tray icon, untick **Tray icon** on the General screen; NotesBook keeps running. Open the settings from the
Start menu then.

## Starting at login

The installer puts `NotesBook.lnk` in your Startup folder, so NotesBook starts hidden, with its tray icon, every time
you log in. There's never a console window. Only one copy runs at a time.

To start it without logging in again (after **Quit**, say), open **NotesBook settings** from the Start menu: it
starts NotesBook in the background, as at login, then opens the settings page.

From a clone of the repository, the same is done with:

```powershell
npm run startup:install      # start at login, and NotesBook settings in the Start menu (asks whether to start it now)
npm run startup:status       # installed? running? last refresh?
npm run startup:start        # start it now, in the background
npm run startup:stop         # stop it (and its tray icon)
npm run startup:uninstall    # don't start at login any more, and remove the Start menu entry
```

## The log

NotesBook writes what it does to `notesbook-os.log` in `%LOCALAPPDATA%\notesbook-os`, one line each: the time, the
level (`INFO`, `WARN` or `ERROR`) and the message. The settings page's **Log** screen shows its end. To open the whole
file, use **Open log file** there, right-click the tray icon → **Open log** (with the notebook on, only while the service is stopped), or in PowerShell:

```powershell
Get-Content "$env:LOCALAPPDATA\notesbook-os\notesbook-os.log" -Tail 50 -Wait
```

## Updates

Once a day NotesBook asks GitHub, anonymously, whether there's a new version (turn it off on the Notifications
screen). A new version shows as a blue dot on the tray icon and on the Overview, with its notes and **Update now**: it
keeps the version you have, installs the new one and restarts, and puts the old one back if the new one doesn't start
within a minute. A new phone app version shows in the app itself: NotesBook downloads it into the APK folder, checked
against the release's SHA-256, and the app says which file to open.

The version you have is in **Settings → Start**, in the notebook. To check without waiting for the day's check, click
**Check for updates** there, or **Check now** on the Overview's Version card (both are hidden while update checks are off).

Running NotesBook from a clone of the repository, **Update now** isn't offered: update with `git pull`. The running
copy keeps its code until it restarts, so within a minute the tray icon offers **Restart NotesBook (updated)**.

## A backup of the vault

In **Settings → Advanced → Backup** (without the notebook, on the General screen), write a **Backup folder**, such as
`D:\Backups`, and save. The first copy is made at once, and then one a day, with the first refresh of the day. While there is
no folder, there are no copies.

Each copy is a folder with the day in its name, `My vault 2026-12-28`, with everything the vault had: notes, images, files,
the trash and Obsidian's settings. Git's and Syncthing's own folders (`.git`, `.stversions`) aren't in it, nor what a link to
another place leads to.

- **Where:** another disk is best, since a copy on the same one is lost with it. The folder has to be outside the vault. A disk
  you plug in now and then works too: the copy is made when it is there.
- **How many:** the newest 14, or the number in **Copies to keep**. The older ones are deleted; nothing else in that folder is
  ever touched. If the vault suddenly has less than half of the files, the last copy from before that is kept too.
- **How much room:** the notes are copied each day. On a disk formatted as NTFS, an image or a PDF that hasn't changed takes
  up room only once, though each copy shows it.
- **The settings:** each copy also has NotesBook's, in `NotesBook settings.json`: the same file as **Export settings…** (see
  Moving to another PC, below), without the OAuth client secret.
- **When it fails**, the same screen says why, and NotesBook tries again every hour. After two days without a copy, it warns you
  as it does of anything else that needs you.

**To get a note back**, open the folder of a day before you lost it, and copy the note to its place in the vault. To look around
first, open that folder in Obsidian, with **Open folder as vault**. Don't move or change what is in a copy: copy from it.

**To get everything back**, on a new PC say, copy a day's folder to where the vault should be, open it in Obsidian, go through
NotesBook's setup with that folder, and choose its `NotesBook settings.json` in **Import settings…**. The sign-ins, the OAuth client secret and
the keys for TMDB, IGDB and Linear are never in the copies: sign in and type those again.

## Moving to another PC

In **Settings → Advanced → Move to another PC** (without the notebook, on the General screen), **Export settings…** saves a
file with the settings of the screens: accounts and calendars, task lists, vault structure, habits, apps, notifications,
the language of the notes, the Google OAuth client ID, and the sections' order, colours, pages and templates. It has no Google sign-ins, no key for TMDB, IGDB or Linear, and not
this PC's vault, APK and backup folders. The OAuth client secret is only in it when you tick **Include
the Google OAuth client secret**: then keep the file like a password.

The file also has the vault's Obsidian settings: the core plugins that are on, each community plugin (its version,
whether it's on, and its settings) and Obsidian's own settings files. Values named like a password, token or key are
written as `(hidden)`. The same list is under **Obsidian plugins**, on the same screen.

On the other PC, install NotesBook and go through the setup (the vault folder and the OAuth client). Then, in the
same place, **Import settings…** and choose the file. Before anything changes, it shows:

- which screens' settings it changes,
- how this vault's Obsidian settings differ from the file's: core and community plugins that are off or not installed
  here, and each setting that differs.

**Import** replaces NotesBook's settings with the file's. This PC keeps its vault, APK and backup folders, and its own OAuth
client secret unless the file has one. The previous settings are kept as `config.json.bak`, and the sections' as `notebook.json.bak` in the state folder. Importing never changes
Obsidian's settings: change what it lists in Obsidian. Then sign in to each Google account on the Google screen.

From a clone of the repository, the same with:

```powershell
node src/cli.ts settings export notesbook-settings.json [--with-secret]
node src/cli.ts settings import notesbook-settings.json --dry-run    # what it would change
node src/cli.ts settings import notesbook-settings.json
```

## Uninstalling

Windows Settings → Apps → NotesBook → **Uninstall** (or from the Start menu). It asks whether to delete NotesBook's
settings, Google sign-ins and state too. Your vault is never touched.

## Where things are

| What | Where |
|---|---|
| The program | `%LOCALAPPDATA%\Programs\NotesBook` (after **Update now**, the version before is in `NotesBook.previous`) |
| Settings | `%APPDATA%\notesbook-os\config.json` |
| Google sign-ins | `%LOCALAPPDATA%\notesbook-os\tokens\`, encrypted by Windows for your user on this PC: another user, a backup or a copy of the file can't read them |
| State, log, backups | `%LOCALAPPDATA%\notesbook-os\` (`state.json`, `notesbook-os.log`, `backups\`) |
| Start at login | `NotesBook.lnk` in your Startup folder |
| The settings window's profile | `%LOCALAPPDATA%\notesbook-os\settings-window\` (its cookie for the page only) |

Nothing secret is ever written to the vault.

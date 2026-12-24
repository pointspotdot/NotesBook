# Phone app

**NotesBook** for Android reads the Health Connect data your habits use (steps, workouts, sleep, water…) and writes
it into your vault on the phone, in files of its own. The service on the PC reads those files and fills in your
habits. The app is optional: without it, your habits are what you type in the daily note.

## What the app writes

In the phone app's folder (`Health/Phone` by default; see [Vault roles and habits](vault-roles-and-habits.md)):

- `YYYY-MM Phone log.md`, one per month: steps and workouts per day;
- one file per month for each other data type a habit uses (sleep, hydration, weight, resting heart rate, distance,
  active calories, mindfulness minutes, heart rate variability, body fat, floors climbed), such as
  `2026-12 Sleep (phone).md`: one line per day, like `- 2026-12-05 · duration 7.42 h`, or `no data` (never 0).
  Mindfulness needs a phone whose Health Connect has it (Android 15 and later); on others it reads `no data`;
- `YYYY-MM Period (phone).md`, only with the cycle read from the phone (Folders and notes, Cycle): the days of the
  period Health Connect has, like `- 2026-12-03 · period 1 · flow 2` (flow 1 light, 2 medium, 3 heavy, when known);
- `Phone app status.md`: when it last synced, the result, its version and whether background sync is on. The
  settings page on the PC shows it;
- `Shared notes (phone).md` (named in NotesBook's language): what you shared to the app, a line
  each, for the PC to put in the inbox (see **Quick capture** below). The app keeps a month of them.

Don't edit these files: the app rewrites them.

**Only what your habits use.** The habits are set on the PC (settings page → **Habits**). The service writes the
data types they use into **`NotesBook.json`** at the vault root, and the app asks Health Connect for those only.
After adding a habit with a new data type (or turning on the cycle from the phone), open the app's **Settings**
(the gear): **Health Connect access** lists each access it needs, one per data type and reading in the background,
as **Allowed**, **Not allowed** or **Not on this phone**. **Allow the missing ones** asks for those; **Open Health
Connect** is where to take one back. An access not given doesn't stop the sync: the rest is read, that type's file is
left as it was, and the result says what wasn't read. Steps and workouts share the monthly log: the one not allowed keeps
its lines as they were. With no access at all, nothing is read, and the sync says so.
Sleep counts on the day you wake up: the night, not naps.

`NotesBook.json` also tells the app its folder and file names, so **it must reach the phone** with the rest of the
vault. It's a plain, visible file on purpose: Obsidian and its sync plugins skip files whose names start with a dot.

## How the vault reaches the phone

NotesBook doesn't sync the vault itself: something else carries it between the PC and the phone, and **Vault sync**
(General screen, or the setup page) tells NotesBook what. The phone app reads it from `NotesBook.json`.

| Vault sync | On the PC | On the phone | Open Home runs (with Advanced URI) |
|---|---|---|---|
| **Syncthing** (the default) | **Syncthing**, sharing the vault folder with the phone | **Syncthing-Fork**, with the same folder | Nothing: Syncthing sends the files by itself, as they change |
| **Git** | The vault is a Git repository (a private one, on GitHub or any Git host), with the **Git** plugin | The Git plugin, with the same repository | The Git plugin's **Commit-and-sync** (commit, pull, push) |
| **Something else** | Obsidian Sync, Syncthing… | The same | Nothing of its own: set **Sync now command** if yours has one |

**Sync now command** (General screen): the Obsidian command Open Home runs, as `plugin-id:command-id` (for example
`obsidian-git:push`). Empty, it's the one in the table. An Obsidian command's id is
in its plugin's code; the Advanced URI plugin's own **Copy URI for command** shows it too.

### Setting up Syncthing

Syncthing runs on the PC and on the phone, and syncs the vault folder directly between them: no account, no cloud.
The names below are the ones in [Syncthing's documentation](https://docs.syncthing.net/intro/getting-started.html).

**On the PC**

1. Install Syncthing so that it starts at login. Syncthing has no official Windows installer;
   [Syncthing Windows Setup](https://github.com/Bill-Stewart/SyncthingWindowsSetup) installs it and starts it at
   logon (**Start Syncthing automatically when logging on**, on by default).
2. Open its page at `http://localhost:8384`. **Actions** → **Show ID** shows this PC's device ID.

**On the phone**

3. Install **Syncthing-Fork** from [F-Droid](https://f-droid.org/packages/com.github.catfriend1.syncthingfork/) (the
   official Android app was discontinued; this one carries on).
4. Let it run in the background: on most phones, Settings → Apps → Syncthing-Fork → Battery → **Unrestricted**.
   Battery savers are the most common reason a sync doesn't run; [dontkillmyapp.com](https://dontkillmyapp.com) has
   the steps for each brand.
5. In the app, add the PC as a device, with its device ID (the app can scan it as a QR code). On the PC, accept the
   phone when Syncthing asks.

**The vault folder**

6. On the PC: **Add Folder**. **Folder Label**: the vault's name. **Folder Path**: the vault folder. Share it with the
   phone, then **Save**.
7. On the phone, accept the folder when the app offers it, and give it a new, empty folder (for example
   `Documents/NotesBook`). Empty, the first sync only copies, with no conflicts.
8. Leave out Obsidian's open tabs, which it rewrites all the time on each side: in the folder's ignore patterns (the
   `.stignore` file at the folder's root, which Syncthing never syncs: add it on both devices), add

   ```
   /.obsidian/workspace.json
   /.obsidian/workspace-mobile.json
   ```

9. Once the folder is **Up to Date** on the phone, open it as a vault in Obsidian, and choose it as the vault folder in
   the NotesBook app.

**The vault is already on the phone?** Start with an empty folder anyway, and delete the old copy once the new one is
up to date.

**Versioning (optional):** with **Trash Can File Versioning** on a device, Syncthing keeps there the old version of a
file another device changed or deleted, in a `.stversions` folder. It's set per folder, on each device; off by default.

What to expect:

- Syncthing sends a change within seconds, but only while **both devices are on** and running it: what changes with
  the PC off waits until it's on again. On the PC, NotesBook also asks Syncthing to rescan the vault after each
  refresh, once the vault has been still for 15 seconds (at most two minutes after the refresh), so what it wrote and
  what you were typing go out together. There's nothing to set: it reads the address of Syncthing's web
  page, its API key and the folder that holds the vault from Syncthing's own `config.xml`. The phone app doesn't ask
  (it has no network access); there, Syncthing sees the changes by itself while it runs.
- On different networks the devices still connect, through relays if they must. Connections are always encrypted end
  to end: relays can't see the files. To sync only at home, in the phone app's Syncthing options turn off **NAT
  traversal**, **Global Discovery** and **Relaying**, and leave **Local discovery** on.
- On Windows, a network set to **Public** can force the relays: set your home network to **Private**.
- Syncthing keeps its own `.stfolder` (and `.stversions`) in the folder; Obsidian skips names that start with a dot.

Syncthing runs whether Obsidian is open or not, on either side. The Obsidian plugins sync **only while Obsidian is
open**:

- what NotesBook writes on the PC reaches the phone while Obsidian runs on the PC;
- the app's files reach the PC after you open Obsidian on the phone, and while Obsidian runs on the PC.

With Git, set the Git plugin to commit and sync on a timer (Settings → Git → Automatic), on both sides, or the
files wait until you run **Commit-and-sync**. Git has no conflict copies: when the PC and the phone changed the same
lines, the note keeps both, between `<<<<<<<` and `>>>>>>>` lines, and the agenda's status line says so for a recent
daily note. Keep the side you want and delete the markers.

## Installing the app

1. **Get the APK:**
   - from the QR code on the settings page (**Getting started**, step 5, or the **Phone** screen): it opens the
     app's download from the latest release on GitHub; or
   - **Copy the app** (on the same screens): it copies the one built on this PC to the APK folder (General; by
     default a `NotesBook-os` folder next to the vault), as `NotesBook-<version>.apk`; on the phone, open it from
     there (with Syncthing, share that folder with the phone too).
2. **Tap the APK.** Android asks to allow the browser (or the file manager) to install apps: allow it, then
   **Install** (or **Update**).

### Samsung Auto Blocker

On Samsung phones, **Auto Blocker** blocks apps from outside the Galaxy Store and Play Store. To install:

1. Settings → Security and privacy → **Auto Blocker** → turn it off.
2. Install the app.
3. Turn Auto Blocker back on. The installed app keeps working; turn it off again only to install an update.

### Google Play Protect

Play Protect may say the app is unknown or ask to scan it, because it isn't from the Play Store: choose **More details
→ Install anyway** (or **Install without scanning**). Leave Play Protect itself on.

## Setting up the app

1. **Sources:** in the apps that record your data (Samsung Health, Google Fit, your workout app…), allow them to
   write to Health Connect: steps, exercise, and whatever else your habits use.
2. **Vault folder:** in the app, open **Settings** (the gear), tap **Change vault folder** and pick the folder
   Obsidian uses for the vault on the phone (for example Internal storage → Documents → your vault). The app only
   accepts a folder with `.obsidian` and its phone folder (from `NotesBook.json`).
3. **Health Connect permissions:** in the app's Settings, tap **Health Connect permissions** and allow what it asks
   for and, if offered, **access in the background**. To check later: Settings → Security and privacy → Privacy →
   **Health Connect** → App permissions → NotesBook.
4. **Battery:** Settings → Apps → NotesBook → Battery → **Unrestricted**. On Samsung, also Settings → Battery →
   Background usage limits → **Never sleeping apps** → add NotesBook. Otherwise the phone may delay or skip the
   background runs.

The app's main screen shows when it last synced, with a pill as on the settings page: **synced** (green), **late**
(amber: no sync for a day), **never synced**, or **failed** (red). It's light or dark as the phone is, in the settings
page's colours. Below it, as on the widget's status line, whether your data is on the PC (with **tap Open Home to send it** when
it isn't, and **tap Sync now to sync** after a day without a sync), then what the sync read as tiles (steps today, workouts, the days with each other type) and what it
changed. **Open Home** opens the vault's Home note in Obsidian. Until the vault folder and Health Connect are set up,
a line under the sync says what's missing and opens **Settings** (the gear at the top): the connection, where each
row opens what changes it, the widget's look, the notifications and what the app does.

**With a sync plugin (Git, for example), install the Advanced URI plugin in Obsidian on the phone.** The sync plugins don't notice files written from
outside Obsidian, so the app's files wait on the phone until something makes them sync. With Advanced URI, **Open
Home** also runs the vault sync's command (the Git plugin's **Commit-and-sync**, for example). Without it, Open Home
only opens Obsidian, and you run it yourself from the command palette.

With Syncthing there's no command to run, and no need for Advanced URI: Open Home only opens Obsidian, and Syncthing
sends the app's files as they change, while the PC is on.

**Remind me to send files to the PC** (Settings → Notifications, off by default): after a background sync that
changed the files, the app shows one silent notification; tapping it does what Open Home does. It goes away when you
tap it, when you use Open Home, or once the PC has the files. Turning it on asks to allow notifications. With
Syncthing the files go by themselves, so the app hides this setting and never shows the notification. With the
widget on the home screen there's no notification either: the widget's status line says the same, with its ↗.

**The widget** (4×2, or resized from 4×1 to taller): on the home screen, long-press → Widgets → NotesBook. It shows,
light or dark as the phone is:

- the last sync's pill (synced, late, never synced, failed), and three buttons: **＋**, a new note for the PC's inbox
  (see **Quick capture** below); **Open Home**, which does what the
  app's button does (Obsidian at Home, and with Advanced URI the vault sync, which sends the files to the PC), and
  **sync**, which syncs right there when Health Connect lets the app read in the background and otherwise opens the
  app, which syncs as it opens;
- a status line, when there's something to do: **Last synced 2 days ago · tap ⟳ to sync** (amber) after a day
  without a sync; **On its way to the PC** (grey) for the first hour after a sync the PC doesn't have, while the
  vault sync carries it; then **Not on the PC yet · tap ↗ to send it** (amber): Open Home reloads Obsidian, and the
  vault sync sends the files. When the PC has the phone's latest sync the pill already says **synced**, so the line
  makes room for the PC's items, or says **All on the PC · nothing to do** when there are none (the 4×1 widget
  then shows the app's name and a green bar). The PC tells the
  phone what it has through `NotesBook.json`, which comes back with the vault sync too;
- what needs attention on the PC, as in the **From the PC** card: tapping a line opens its note. The PC saying the
  phone's files haven't reached it, or that the phone hasn't synced, is left out, since the status line says so.

It's redrawn after each sync and every 30 minutes, so a sync that stopped shows as **late** without opening the app.
Tapping anywhere else opens the app. Its layout follows its height:

- **taller (3 rows or more):** the status and each item as cards that share the height, each with a bar in its
  colour, as a calendar widget marks its events;
- **4×2:** the status line and the most urgent item, or the two most urgent items when there's nothing to do,
  with **+2** when there are more;
- **4×1:** one line: **NotesBook** and a green bar when all is well; **NotesBook** and the pill while syncing, late or
  failed; or, with something to do, the pill and what (**Not on the PC**, **Not synced**). Then how many things need
  attention on the PC, with the most urgent's colour bar, and the buttons. The data on its way to the PC isn't
  mentioned: there's nothing to do for it.

**Widget look** (in Settings, or the widget's own settings from a long press on Android 12 and later) sets how
see-through its background and its cards are; the widget changes as the sliders move.

**From the PC:** the app shows what needs attention on the PC (the same list as the tray icon's menu) under **From
the PC**, as the widget's cards; tapping one opens its note in Obsidian. As on the widget, the PC saying the phone's
files haven't reached it is left to the status line above. **Notifications from the PC** (Settings → Notifications)
notifies once when this week's review is ready, and when this phone's files haven't reached the PC; that one not with
the widget on the home screen, whose status line says it.

**Quick capture:** share a link or a text from any app to **NotesBook inbox** (Android's Share), or tap the widget's
**＋**. A small window takes a title (optional) and the text; **Save to the inbox** adds it to the app's shared-notes
file. When that file reaches the PC with the vault sync, the next refresh makes a note of it in the inbox: named after
the title, or the text's first line, or a link's site and page (`example.com – lemon cake`), or "Quick note" and the
time. Each one is made once, even if you've moved the note out of the inbox since. A link to a book, film, series or
game (StoryGraph, Goodreads, Letterboxd, Trakt, TMDB, Backloggd, IGDB) makes a media note instead, and one to a
tabletop game being played (YouTube, Twitch) a liveplay's note: see **Quick capture** and **Liveplays** in [How it works](how-it-works.md).

## When it syncs

Every 3 hours in the background (when the phone's Health Connect allows reading in the background), when you open the
app, and with **Sync now**. Each run rewrites the last 7 days, so late data and corrections are picked up; older days
stay as they are.

- **Steps** are Health Connect's daily total, which counts phone and watch steps once.
- **Workouts** recorded by two apps at the same time (overlapping by at least half of the shorter one) appear once.

## Updates

When a new version of the app is released, the PC downloads it from GitHub and puts it in the APK folder
(`NotesBook-os` next to the vault unless you changed it on the General screen), keeping it only if it matches the
release's SHA-256. The app then says which file to open: open it from the phone's file manager. Android offers **Update**, and the app
keeps its folder and permissions.

The app itself never downloads anything: it has no internet access. If the PC can't put the file there (no APK
folder, or the download failed), the app shows the release's download link instead, for the phone's browser.

## Privacy

The app has no internet permission: it can't send anything anywhere. It only reads Health Connect (the types your
habits use, with your permission), never writes to it, and only opens its own files in the vault folder you chose.

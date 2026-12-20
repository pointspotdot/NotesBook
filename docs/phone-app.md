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
- `Phone app status.md`: when it last synced, the result, its version and whether background sync is on. The
  settings page on the PC shows it;
- `Shared notes (phone).md` (named in NotesBook's language): what you shared to the app, a line
  each, for the PC to put in the inbox (see **Quick capture** below). The app keeps a month of them.

Don't edit these files: the app rewrites them.

**Only what your habits use.** The habits are set on the PC (settings page → **Habits**). The service writes the
data types they use into **`NotesBook.json`** at the vault root, and the app asks Health Connect for those only.
After adding a habit with a new data type, open the app's **Settings** (the gear) and tap **Health Connect
permissions** to allow it.
Sleep counts on the day you wake up: the night, not naps.

`NotesBook.json` also tells the app its folder and file names, so **it must reach the phone** with the rest of the
vault. It's a plain, visible file on purpose: Obsidian and its sync plugins skip files whose names start with a dot.

## How the vault reaches the phone

NotesBook doesn't sync the vault itself: something else carries it between the PC and the phone, and **Vault sync**
(General screen, or the setup page) tells NotesBook what. The phone app reads it from `NotesBook.json`.

| Vault sync | On the PC | On the phone | Open Home runs (with Advanced URI) |
|---|---|---|---|
| **OneDrive** (the default) | The vault in your OneDrive folder, and the **OneDrive Sync** plugin | The OneDrive Sync plugin | Obsidian's **Reload app without saving**, after which OneDrive Sync syncs |
| **Git** | The vault is a Git repository (a private one, on GitHub or any Git host), with the **Git** plugin | The Git plugin, with the same repository | The Git plugin's **Commit-and-sync** (commit, pull, push) |
| **Google Drive** | The vault in a Google Drive folder (Google Drive for desktop) | An app or plugin that syncs that folder | Nothing of its own: set **Sync now command** if yours has one |
| **Something else** | Obsidian Sync, Syncthing, Dropbox… | The same | Nothing of its own: set **Sync now command** if yours has one |

**Sync now command** (General screen): the Obsidian command Open Home runs, as `plugin-id:command-id` (for example
`onedrive-sync:sync-now` or `obsidian-git:push`; OneDrive Sync's becomes the reload, as in the table). Empty, it's
the one in the table. An Obsidian command's id is
in its plugin's code; the Advanced URI plugin's own **Copy URI for command** shows it too.

The Obsidian plugins sync **only while Obsidian is open**:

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
     default `OneDrive\NotesBook-os`), as `NotesBook-<version>.apk`; on the phone, open it from there (the OneDrive
     app, for the default).
2. **Tap the APK.** Android asks to allow the browser (or the OneDrive app) to install apps: allow it, then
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
page's colours. Below it, as on the widget, whether your data is on the PC (with **tap Open Home to send it** when
it isn't), then what the sync read as tiles (steps today, workouts, the days with each other type) and what it
changed. **Open Home** opens the vault's Home note in Obsidian. Until the vault folder and Health Connect are set up,
a line under the sync says what's missing and opens **Settings** (the gear at the top): the connection, where each
row opens what changes it, the widget's look, the notifications and what the app does.

**Install the Advanced URI plugin in Obsidian on the phone.** The sync plugins don't notice files written from
outside Obsidian, so the app's files wait on the phone until something makes them sync. With Advanced URI, **Open
Home** also runs the vault sync's command (the Git plugin's **Commit-and-sync**, for example). Without it, Open Home
only opens Obsidian, and you run it yourself from the command palette.

With OneDrive Sync, Open Home reloads Obsidian instead of running **Sync now**: on Android, Obsidian often misses
files another app rewrote, and OneDrive Sync only sends what Obsidian has seen change, so Sync now alone sends
nothing. The reload reads the vault again, and OneDrive Sync syncs as Obsidian starts. Keep OneDrive Sync's startup
sync on (its default). Without Advanced URI, run **Reload app without saving** from the command palette yourself.

**Remind me to send files to the PC** (Settings → Notifications, off by default): after a background sync that
changed the files, the app shows one silent notification; tapping it does what Open Home does. It goes away when you
tap it, when you use Open Home, or once the PC has the files. Turning it on asks to allow notifications.

**The widget** (4×2, or resized from 4×1 to taller): on the home screen, long-press → Widgets → NotesBook. It shows,
light or dark as the phone is:

- the last sync's pill (synced, late, never synced, failed), and three buttons: **＋**, a new note for the PC's inbox
  (see **Quick capture** below); **Open Home**, which does what the
  app's button does (Obsidian at Home, and with Advanced URI the vault sync, which sends the files to the PC), and
  **sync**, which syncs right there when Health Connect lets the app read in the background and otherwise opens the
  app, which syncs as it opens;
- whether your data is on the PC: **Your data is on the PC** (green) when the PC has the phone's latest sync; **On
  its way to the PC** (grey) for the first hour after a sync it doesn't have, while the vault sync carries it; then
  **Not on the PC yet · tap ↗ to send it** (amber): Open Home reloads Obsidian, and the vault sync sends the files.
  The PC tells the phone what it has through `NotesBook.json`, which comes back with the vault sync too;
- what needs attention on the PC, as in the **From the PC** card: tapping a line opens its note. The PC saying the
  phone's files haven't reached it is left out, since the line above already says so.

It's redrawn after each sync and every 30 minutes, so a sync that stopped shows as **late** without opening the app.
Tapping anywhere else opens the app. Its layout follows its height:

- **taller (3 rows or more):** the status and each item as cards that share the height, each with a bar in its
  colour, as a calendar widget marks its events;
- **4×2:** the status line, then the most urgent item, with **+2** when there are more;
- **4×1:** one line: the pill, whether the data is on the PC, how many things need attention on the PC, and the
  buttons.

**Widget look** (in Settings, or the widget's own settings from a long press on Android 12 and later) sets how
see-through its background and its cards are; the widget changes as the sliders move.

**From the PC:** the app shows what needs attention on the PC (the same list as the tray icon's menu) under **From
the PC**, as the widget's cards; tapping one opens its note in Obsidian. As on the widget, the PC saying the phone's
files haven't reached it is left to the status line above. **Notifications from the PC** (Settings → Notifications)
notifies once when this phone's files haven't reached the PC, and when this week's review is ready.

**Quick capture:** share a link or a text from any app to **NotesBook inbox** (Android's Share), or tap the widget's
**＋**. A small window takes a title (optional) and the text; **Save to the inbox** adds it to the app's shared-notes
file. When that file reaches the PC with the vault sync, the next refresh makes a note of it in the inbox: named after
the title, or the text's first line, or a link's site and page (`example.com – lemon cake`), or "Quick note" and the
time. Each one is made once, even if you've moved the note out of the inbox since. A link to a book, film, series or
game (StoryGraph, Goodreads, Letterboxd, Trakt, TMDB, Backloggd, IGDB) makes a media note instead: see **Quick
capture** in [How it works](how-it-works.md).

## When it syncs

Every 3 hours in the background (when the phone's Health Connect allows reading in the background), when you open the
app, and with **Sync now**. Each run rewrites the last 7 days, so late data and corrections are picked up; older days
stay as they are.

- **Steps** are Health Connect's daily total, which counts phone and watch steps once.
- **Workouts** recorded by two apps at the same time (overlapping by at least half of the shorter one) appear once.

## Updates

When a new version of the app is released, the PC downloads it from GitHub and puts it in the APK folder
(`OneDrive\NotesBook-os` unless you changed it on the General screen), keeping it only if it matches the release's
SHA-256. The app then says which file to open: open it from the OneDrive app. Android offers **Update**, and the app
keeps its folder and permissions.

The app itself never downloads anything: it has no internet access. If the PC can't put the file there (no APK
folder, or the download failed), the app shows the release's download link instead, for the phone's browser.

## Privacy

The app has no internet permission: it can't send anything anywhere. It only reads Health Connect (the types your
habits use, with your permission), never writes to it, and only opens its own files in the vault folder you chose.

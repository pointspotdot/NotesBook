# Getting started

This guide follows what you see the first time: the installer, the setup page, then the **Getting started** screen
of the settings window. Plan about thirty minutes, most of it for the Google Cloud project.

You need Windows 10 or 11, [Obsidian](https://obsidian.md/) and a Google account. The phone app is optional, for
Android.

## 1. Install

Download `NotesBook-Setup-<version>.exe` from the latest release on GitHub and run it.

- It installs for you only, with no administrator rights, into `%LOCALAPPDATA%\Programs\NotesBook`.
- It brings its own copy of Node.js: there's nothing else to install.
- Windows SmartScreen may say the publisher is unknown: **More info → Run anyway**.

At the end it starts NotesBook and opens the setup page in your browser.

## 2. The setup page

![The setup page](images/setup.png)

Three steps, on one page:

1. **Your vault.** The folder of your Obsidian notes. An existing vault is fine: NotesBook only adds to it, and asks
   before changing anything it didn't write. For a new vault, choose where it goes and NotesBook makes the folder.
   If you want the phone app, also choose **how the vault reaches the phone**: Syncthing (on the PC and the phone, which
   syncs the vault folder directly between them, with no account), a Git repository (with the Git plugin), or
   something else (see [Phone app](phone-app.md), "How the vault reaches the phone"). Also choose the **language** of what NotesBook writes in the vault (headings, the agenda, property
   names).
2. **Google.** NotesBook reads your calendars and tasks through a Google Cloud project of your own, so nobody else's
   server is involved. The page lists the four steps in short; [Google setup](google-setup.md) has them in full. At
   the end you download the client's JSON file: load it on the page (or paste the client ID and secret). Then give
   your Google account a short name, such as `personal`.
3. **Save and start.** NotesBook saves its settings, starts, and opens its settings in a window of their own (see
   [The settings page](settings.md), "The settings window").

## 3. Getting started

![The Getting started screen](images/getting-started.png)

The settings window opens on **Getting started**: what's left to set up, in order. A bar at the top shows how many of
the three steps you need are done. The step to do now is outlined and marked **next**; a finished step folds to one
line (click it to open it again). Each step links to its screen at the right of its title, and the list updates as
you go. You can come back to it at any time from the sidebar.

1. **Sign in to Google.** NotesBook opens Google's sign-in in your browser. Choose your account and allow every
   permission it asks for. Google warns that the app isn't verified: that's expected, as it's your own project.
   Choose **Continue** (or **Advanced → Go to …**).
2. **Choose your calendars.** Tick the calendars to show in the daily note's agenda, and choose what their events do
   in the vault: nothing, a note in the inbox, or a note in a folder of your choice. Google lists them once the account
   has signed in.
3. **Choose your task lists** (optional). Each Google Tasks list you sync gets a note in the vault, and a tag
   (`#gtask/<tag>`) for tasks you write anywhere else.
4. **Set up the vault.** Open the vault in Obsidian once, so it has its `.obsidian` folder. Then go to **Vault
   check**: it lists the plugins and Obsidian settings NotesBook expects, and the templates and notes it needs.
   **Fix all** (on this step, or on Vault check) creates what's missing; it shows every change first and only adds,
   never removes. The plugins and Obsidian's own settings you set in Obsidian: each item says where. See [Obsidian
   settings](obsidian-settings.md).
5. **Set up the phone** (optional). Install the Android app from its QR code (or **Copy the app**), then
   follow the steps on the screen. See [Phone app](phone-app.md).
6. **All set.** NotesBook refreshes the vault every few minutes while the PC is on (**Refresh**, under General), and
   starts when you log in.

![The vault check, with everything set up](images/vault-check.png)

## 4. The first day

- **Today's daily note** appears in the daily notes folder (`Daily` by default), with the agenda at the top: the
  status line (only when something needs attention), then **📅 Agenda**: the day's events, then its tasks. Tick a task there and it's
  completed in Google at the next refresh.
- **The tray icon** (next to the clock) shows NotesBook's logo. A coloured dot means something needs you: hover over
  it, or right-click it for the list. Windows 11 may hide new icons under `^`: see [The settings page](settings.md),
  "The tray icon".
- **Right-click the tray icon** for Open Home, Open today's note, Refresh now, Open log and Settings.
- **Event notes** appear in your inbox (or the folder you chose) for the next 14 days. Write in them freely: NotesBook
  only keeps its own properties and its section up to date.

## What next

- [Vault roles and habits](vault-roles-and-habits.md): change where things go, and set up your own habits.
- [How NotesBook works](how-it-works.md): what each refresh does, task sync, the weekly review.
- [The settings page](settings.md): every screen, and the tray icon.
- [Troubleshooting](troubleshooting.md): if something doesn't arrive.

## Without the installer

Developers can run NotesBook from a clone of the repository with Node 24: `npm install`, `npm run webview2` (for the
settings window), then `npm start`. With no settings file yet, the same setup page opens. After a `git pull`, the
tray icon offers **Restart NotesBook (updated)**, to run the new code. See `CONTRIBUTING.md` in the repository.

# Getting started

This guide follows what you see the first time: the installer, a few questions about your notebook, and its first
day. It takes about five minutes. Connecting Google takes ten or fifteen more, and can wait.

You need Windows 10 or 11. The rest is optional: a Google account, to see your events and tasks on each day;
[Obsidian](https://obsidian.md/), to open the same notes there; and an Android phone, for the phone app.

## 1. Install

Download `NotesBook-Setup-<version>.exe` from the latest release on GitHub and run it.

- It installs for you only, with no administrator rights, into `%LOCALAPPDATA%\Programs\NotesBook`.
- It brings its own copy of Node.js: there's nothing else to install.
- Windows SmartScreen may say the publisher is unknown: **More info → Run anyway**.

At the end, leave **Open NotesBook** ticked: it opens in a window of its own, with the first questions. Later, open it from
the Start menu, under **NotesBook**.

## 2. Your notebook

![Choosing the sections](images/setup.png)

One question at a time. **Back** goes to the one before, and nothing is made until the last.

1. **The language**, for the window, the folders and the habits.
2. **Where your notes go.** Choose a folder, and NotesBook makes it. If you have notes in Obsidian already, choose their
   folder: they stay as they are, your folders become the sections, and the next two questions are skipped.
3. **What you want in your notebook.** Each choice is a section with a folder of its own: projects, ideas, media,
   people, health, crafts and others. Turn on only what you want. Home, Today and the journal are always there. You can change
   all of it later, under **Settings → Appearance → Sections**.
4. **What you want to keep up each day.** The habits to tick or fill in, and any of your own.
5. **Google**, if you use Google Calendar or Google Tasks. **Leave it for later** and everything else works; you connect it
   whenever you like, under **Settings → Accounts → Google**. To connect it now, [Google setup](google-setup.md) has the
   steps: at the end you download a file, open it here, and give your account a short name, such as `personal`.

**Make my notebook** makes the folders, the templates and the first notes, and opens the notebook in a window of its own.
Without Google it opens on **Today**. With Google, or with notes from before, it opens on **Getting started**, for
what is left to do.

## 3. Getting started

![The Getting started screen](images/getting-started.png)

**Settings → Start → Getting started** shows what's left to set up, in order. A bar at the top shows how many of the
steps you need are done; without Google, its steps are optional. The step to do now is outlined and marked **next**; a finished step folds to one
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
4. **Set up the vault.** In a notebook made here, this is done already. With notes from before, **Vault check** lists the
   templates and notes NotesBook needs and, if you use Obsidian with the same folder, its plugins and settings.
   **Fix all** (on this step, or on Vault check) creates what's missing; it shows every change first, and keeps
   a copy of each file it changes. The plugins and Obsidian's own settings you set in Obsidian: each item says where. See [Obsidian
   settings](obsidian-settings.md).
5. **Set up the phone** (optional). Install the Android app from its QR code (or **Copy the app**), then
   follow the steps on the screen. See [Phone app](phone-app.md).
6. **All set.** NotesBook refreshes the vault every few minutes while the PC is on (**Refresh**, under General), and
   starts when you log in.

![The vault check, with everything set up](images/vault-check.png)

## 4. The first day

- **Today's daily note** appears in the daily notes folder (`📅 Journal` in a notebook made here), with the agenda at the top: the
  status line (only when something needs attention), then **📅 Agenda**: the day's events, then its tasks. Tick a task there and it's
  completed in Google at the next refresh.
- **The tray icon** (next to the clock) shows NotesBook's logo. A coloured dot means something needs you: hover over
  it, or right-click it for the list. Windows 11 may hide new icons under `^`: see [The settings page](settings.md),
  "The tray icon".
- **Click the tray icon** to open the notebook. Right-click it for a new note in the inbox, **Refresh now**, Obsidian and
  **Settings**.
- **Event notes** appear in your inbox (or the folder you chose) for the next 14 days. Write in them freely: NotesBook
  only keeps its own properties and its section up to date.

## What next

- [Using the notebook](notebook.md): what each page does.
- [Linear](linear.md): if you use it, your issues in the agenda and on a board.
- [Vault roles and habits](vault-roles-and-habits.md): change where things go, and set up your own habits.
- [How NotesBook works](how-it-works.md): what each refresh does, task sync, the weekly review.
- [The settings page](settings.md): every screen, and the tray icon.
- [Troubleshooting](troubleshooting.md): if something doesn't arrive.

## Without the installer

Developers can run NotesBook from a clone of the repository with Node 24: `npm install`, `npm run webview2` (for the
settings window), then `npm start`. With no settings file yet, the same setup page opens. After a `git pull`, the
tray icon offers **Restart NotesBook (updated)**, to run the new code. See `CONTRIBUTING.md` in the repository.

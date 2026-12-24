<p align="center"><img src="assets/logo/notesbook-logo.svg" width="112" alt="NotesBook logo"></p>

# NotesBook

NotesBook is a notebook for your days, on your own Windows PC: today's page with your agenda, tasks and habits, and a
coloured divider for each part of your life. Your notes are plain Markdown files in a folder of yours, so
[Obsidian](https://obsidian.md/) can open them too.

It can bring in your Google Calendar and Google Tasks, and an optional Android app adds the health data your habits use
from your phone.

![The notebook open on Today, with habits, the agenda, tasks and the day's page, and the dividers at the side](docs/images/notebook.png)

## What it does

### The notebook

- **Today:** the day's habits, events and tasks, what you read, watched or listened to, and the day's page to write in.
- **A divider for each folder** of your vault, with a page that suits it: a calendar for your days, a shelf of covers
  for books and films, and pages for projects, crafts, tabletop games, health, people and more. You choose which to
  show, and can make, rename and remove them.
- **Writing** in any note, with images, a PDF open beside it, and templates of your own.
- **Search** across all your notes.
- **Light and dark**, in English or Portuguese.

The notebook and Obsidian work on the same files: use one, the other, or both. See
[Using the notebook](docs/notebook.md).

### In the background

Every few minutes while your PC is on:

- **Today's daily note**, made from your template, with an **agenda**: today's events and the tasks due today or
  overdue. Ticking a task in the note completes it in Google Tasks.
- **A note for each calendar event** in the next two weeks, in your inbox or a folder you choose, kept up to date
  when the event changes. Your own notes in it are never touched.
- **Two-way task sync** for the Google Tasks lists you choose: one note per list, plus tasks you tag anywhere in the
  vault (`#gtask/home`). Tick, edit, add or delete on either side.
- **Habits** as properties of the daily note: typed by you, or filled from the phone (steps, workouts, sleep,
  water…) through Health Connect, with targets and levels for heatmaps.
- **A weekly review** every Sunday: your inboxes, overdue tasks, next week's events, the week's habits and media. And
  a **monthly and yearly review**: each habit's month or year, the tasks done, the projects started and finished, the
  media finished, the busiest days.
- **Monthly notes** (health, training log) made at the start of each month.
- **A tray icon** that opens the notebook, takes a quick note and shows when something needs you, and a **vault check**
  that sets up the templates and notes NotesBook needs, showing every change before it makes it.

On its own, NotesBook only adds to your vault and keeps what you wrote; only you change, move or rename your notes. See
[How NotesBook works](docs/how-it-works.md).

## Requirements

- **Windows** 10 or 11.
- **Optional: [Obsidian](https://obsidian.md/)**, to open the same notes there. NotesBook starts a vault of its own
  without it.
- **Optional: a Google account**, for its events and tasks, and about fifteen minutes to create your own Google Cloud
  project for it (free; the setup walks you through it).
- **Optional: an Android phone** with Health Connect, for the phone app. The vault then has to reach the phone:
  through Syncthing (on the PC and the phone: it syncs the folder directly between them, with no account), a Git
  repository (the Git plugin), or another sync. See [Phone app](docs/phone-app.md).

## Installation

1. Download `NotesBook-Setup-<version>.exe` from the latest release on GitHub and run it. It installs for you only
   (no administrator rights), with its own copy of Node.js: nothing else to install. Windows SmartScreen may warn
   about an unknown publisher: **More info → Run anyway**.
2. **A few questions** open in your browser: the language, where your notes go, the dividers and habits you want, and
   whether to connect Google now or later.
3. **Your notebook** opens in its own window. With Google, or with a vault you already had, **Getting started** shows what
   is left: signing in, your calendars and task lists, the vault check and, if you want, the phone app.

Step by step, with screenshots: [Getting started](docs/getting-started.md).

**For developers:** clone the repository and run it with Node 24: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

| Guide | What's in it |
|---|---|
| [Getting started](docs/getting-started.md) | Installing, the first-run setup, and the first day |
| [Questions](docs/questions.md) | Short answers to what people ask most |
| [Using the notebook](docs/notebook.md) | The dividers and their pages, Today, writing, images and PDFs |
| [Google setup](docs/google-setup.md) | Your Google Cloud project and OAuth client, signing in, Workspace accounts |
| [Phone app](docs/phone-app.md) | Installing and setting up the Android app, and how its data reaches the PC |
| [Settings](docs/settings.md) | Every screen, the tray icon, starting at login, updates |
| [Vault roles and habits](docs/vault-roles-and-habits.md) | Where NotesBook finds things in your vault, and how habits work |
| [How NotesBook works](docs/how-it-works.md) | The agenda, event notes, task sync, the reviews, media |
| [Obsidian settings](docs/obsidian-settings.md) | The plugins and settings NotesBook expects |
| [Projects](docs/projects.md) | Notes you come back to, in today's agenda with where you left off |
| [Kits](docs/kits.md) | A convention for games, courses and manuals that come with a PDF |
| [Troubleshooting](docs/troubleshooting.md) | When something doesn't arrive, or the tray icon is amber |

The same guides are in the app, under **Settings → Help**, in English and in
[Portuguese](docs/pt/).

## Privacy

- **Your data stays on your PC and in your vault.** NotesBook has no servers of its own and sends nothing to its
  developers: no accounts, no analytics, no telemetry.
- **Google:** NotesBook talks to Google directly, through a Google Cloud project that you create and own. It reads
  your calendar events and the list of your calendars (read-only), and reads and updates your tasks (to tick, add
  and edit them). Your sign-ins are kept on this PC only, in `%LOCALAPPDATA%\notesbook-os\tokens`, encrypted by
  Windows for your user; the client secret stays in your settings file and is never shown in
  Settings. You can remove NotesBook's access at any time in your Google account's permissions.
- **Books, films, music and other media:** to find a cover and the details, NotesBook sends the title, and the author,
  artist or year when it helps, to public services such as Open Library, TMDB, MusicBrainz and Wikipedia. A link you
  add for one is opened to read its title. What you write in the note is not sent. See
  [How NotesBook works](docs/how-it-works.md) for which ones.
- **Health Connect (phone app):** the app reads only the data types your habits use (for example steps, exercise and
  sleep), asks permission for each, and writes daily summaries into your vault on the phone. It never writes to
  Health Connect and sends nothing over the network; your vault's own sync (Syncthing, Git…) brings
  the files to the PC.
- **The notebook and its settings** are served on `127.0.0.1` only, never on the network, and need a one-time link from
  the tray icon. They open in a window of their own, which shares nothing with your browser.
- **Update check:** once a day, NotesBook asks GitHub's public API for the latest release, anonymously. You can turn
  it off in **Settings → Notifications**.

## About this project

NotesBook is a personal project: it started as a tool for one person's own Obsidian vault and daily routine, and is
shared in case it's useful to others. It's maintained in spare time, so support and new features are best effort.

It was built with [Claude Code](https://claude.com/claude-code), Anthropic's AI coding assistant. The project's
direction, decisions and testing are the maintainer's; much of the code, the tests and the documentation were written
with Claude Code, and the commits it helped with say so in a `Co-Authored-By` line.

## License

NotesBook is free software: you can redistribute it and/or modify it under the terms of the GNU General Public
License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later
version. See [LICENSE](LICENSE).

**The logo** (in [assets/logo](assets/logo), and the icons made from it) is part of the project and is under the same
license, GPL-3.0-or-later.

Third-party software bundled with or used by NotesBook, and its licenses: [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

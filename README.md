<p align="center"><img src="assets/logo/notesbook-logo.svg" width="112" alt="NotesBook logo"></p>

# NotesBook

NotesBook brings your Google Calendar, your Google Tasks and your habits into your Obsidian vault, on your own PC.
A small Windows service keeps today's daily note filled in, and an optional Android app adds the health data your
habits use from your phone.

![The settings page's Overview](docs/images/overview.png)

## What it does

Every few minutes while your PC is on:

- **Today's daily note**, made from your template, with an **agenda**: today's events and the tasks due today or
  overdue. Ticking a task in the note completes it in Google Tasks.
- **A note for each calendar event** in the next two weeks, in your inbox or a folder you choose, kept up to date
  when the event changes. Your own notes in it are never touched.
- **Linear issues** assigned to you, in the agenda next to your tasks; ticking one completes it in Linear
  ([Linear](docs/linear.md)).
- **Two-way task sync** for the Google Tasks lists you choose: one note per list, plus tasks you tag anywhere in the
  vault (`#gtask/home`). Tick, edit, add or delete on either side.
- **Habits** as properties of the daily note: typed by you, or filled from the phone (steps, workouts, sleep,
  water…) through Health Connect, with targets and levels for heatmaps.
- **A weekly review** every Sunday: your inboxes, overdue tasks, next week's events, the week's habits and media. And
  a **monthly and yearly review**: each habit's month or year, the tasks done, the projects started and finished, the
  media finished, the busiest days.
- **Monthly notes** (health, training log) made at the start of each month.
- **A settings window**, kept apart from your browser, a **tray icon** that shows when something needs you, and a **vault check**
  that sets up the templates and notes NotesBook needs, showing every change before it makes it.

NotesBook only adds to your vault and keeps what you wrote: see [How NotesBook works](docs/how-it-works.md).

## Requirements

- **Windows** 10 or 11.
- **[Obsidian](https://obsidian.md/)**, with a vault (or an empty folder for a new one).
- **A Google account**, and about fifteen minutes to create your own Google Cloud project for it (free; the setup
  walks you through it).
- **Optional: an Android phone** with Health Connect, for the phone app. The vault then has to reach the phone:
  through OneDrive (the Obsidian OneDrive Sync plugin), a Git repository (the Git plugin), Google Drive, or another
  sync. See [Phone app](docs/phone-app.md).

## Installation

1. Download `NotesBook-Setup-<version>.exe` from the latest release on GitHub and run it. It installs for you only
   (no administrator rights), with its own copy of Node.js: nothing else to install. Windows SmartScreen may warn
   about an unknown publisher: **More info → Run anyway**.
2. **Setup** opens in your browser: your vault, your Google client, and a name for your account.
3. **Getting started** opens next, in the settings window: sign in to Google, choose your calendars and task lists,
   let the vault check set up your vault, and, if you want, install the phone app.

Step by step, with screenshots: [Getting started](docs/getting-started.md).

**For developers:** clone the repository and run it with Node 24: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

| Guide | What's in it |
|---|---|
| [Getting started](docs/getting-started.md) | Installing, the first-run setup, and the first day |
| [Google setup](docs/google-setup.md) | Your Google Cloud project and OAuth client, signing in, Workspace accounts |
| [Phone app](docs/phone-app.md) | Installing and setting up the Android app, and how its data reaches the PC |
| [The settings page](docs/settings.md) | Every screen, the tray icon, starting at login, updates |
| [Vault roles and habits](docs/vault-roles-and-habits.md) | Where NotesBook finds things in your vault, and how habits work |
| [How NotesBook works](docs/how-it-works.md) | The agenda, event notes, task sync, the reviews, media |
| [Obsidian settings](docs/obsidian-settings.md) | The plugins and settings NotesBook expects |
| [Projects](docs/projects.md) | Notes you come back to, in today's agenda with where you left off |
| [Kits](docs/kits.md) | A convention for games, courses and manuals that come with a PDF |
| [Troubleshooting](docs/troubleshooting.md) | When something doesn't arrive, or the tray icon is amber |

The same guides are under **Help** on the settings page.

## Privacy

- **Your data stays on your PC and in your vault.** NotesBook has no servers of its own and sends nothing to its
  developers: no accounts, no analytics, no telemetry.
- **Google:** NotesBook talks to Google directly, through a Google Cloud project that you create and own. It reads
  your calendar events and the list of your calendars (read-only), and reads and updates your tasks (to tick, add
  and edit them). Your sign-ins are kept on this PC only, in `%LOCALAPPDATA%\notesbook-os\tokens`, encrypted by
  Windows for your user; the client secret stays in your settings file and is never shown on the settings
  page. You can remove NotesBook's access at any time
  in your Google account's permissions.
- **Health Connect (phone app):** the app reads only the data types your habits use (for example steps, exercise and
  sleep), asks permission for each, and writes daily summaries into your vault on the phone. It never writes to
  Health Connect and sends nothing over the network; your vault's own sync (OneDrive, Git, Google Drive…) brings
  the files to the PC.
- **The settings page** is served on `127.0.0.1` only, never on the network, and needs a one-time link from the tray
  icon. It opens in a window of its own, which shares nothing with your browser.
- **Update check:** once a day, NotesBook asks GitHub's public API for the latest release, anonymously. You can turn
  it off on the Notifications screen.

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

# Linear

NotesBook can list your [Linear](https://linear.app/) issues with your tasks in the daily note's agenda, and mark one
done in Linear when you tick it there. It's a first, small version: tell us on GitHub if you'd like more.

## What it does

- **In the agenda:** the issues assigned to you that are **in progress**, or **due today or earlier**, next to your
  Google tasks. Each line shows the issue's ID and title, its team, the due date when it's overdue, and **↗**, a link
  to the issue in Linear:

  `- [ ] ENG-123 Fix the login page · *Linear ENG* [↗](https://linear.app/…) %%t42%%`

- **Ticking** an issue in the note moves it to its team's first *completed* status in Linear. Unticking it moves it
  back to the team's first *unstarted* status (Todo, usually).
- An issue completed in Linear shows as ticked for the rest of the day, then leaves the agenda. Canceled issues leave
  it at once.

It reads only the issues assigned to you, and changes nothing in Linear but the status of an issue you tick.

## Connecting

1. In Linear: **Settings → Account → Security & Access → Personal API keys**, make a key. If your workspace's admins
   have turned API keys off for members, ask them, or use Linear without NotesBook for now.
2. In NotesBook's settings, **Accounts → Linear**: paste the key and click **Connect**. NotesBook tries it with Linear
   first, and keeps it only if Linear accepts it.

Your issues show in today's agenda at the next refresh (within a few minutes).

**Remove key** takes Linear out of the agenda. The key itself stays valid in Linear until you revoke it there.

## Privacy

- The key is kept on this PC only, in `%LOCALAPPDATA%\notesbook-os\linear\key.json`, like the Google sign-ins. It's
  never written to the settings file, a settings export, the vault or `NotesBook.json`.
- The issues' IDs and titles are written into your daily notes, so they reach wherever your vault syncs: your phone,
  OneDrive, a Git repository. Think about that if your work's issues are confidential.
- NotesBook talks only to Linear's API (`api.linear.app`), and only to read your assigned issues and change the status
  of the ones you tick.

## When something goes wrong

- **"Linear refused the API key"** in the agenda's status line and on the tray icon: the key was revoked, or API keys
  were turned off for your workspace. Make a new key and enter it on the Accounts screen. Ticks made meanwhile are
  kept and sent once Linear accepts the new key.
- **Linear can't be reached** (offline): its issues stay in the agenda as they were, and the next refresh tries again.
- A refresh asks Linear once or twice. Linear allows 2,500 requests an hour per person, far more than NotesBook needs.

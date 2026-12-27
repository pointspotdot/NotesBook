# Linear

NotesBook can list your [Linear](https://linear.app/) issues with the day's tasks, and mark one done in Linear when you
tick it. It works with or without a Google account.

## What it does

- **Which issues:** those assigned to you that are **in progress**, or **due today or earlier**. The others stay in
  Linear. An issue given to someone else leaves your agenda.
- **Ticking** an issue moves it to its team's first *completed* status in Linear. Unticking it moves it back to the
  team's first *unstarted* status (Todo, usually).
- **Done or canceled in Linear:** an issue completed there shows as ticked for the rest of the day, then leaves the
  agenda. A canceled one leaves it at once.

NotesBook changes nothing in Linear but the status of an issue you tick. Change its title, its day or who it is
assigned to in Linear.

## Where you see them

- **In the notebook:** in **Today** and on the **Tasks** page, with the team's name. **↗** opens the issue in Linear.
- **On the phone:** the same, as the PC last wrote them. A tick reaches Linear once the vault has synced and the PC has
  refreshed.
- **In Obsidian:** in the daily note's agenda, to tick there too. The issue's number is a link to its page:

  `- [ ] [ENG-12](https://linear.app/…) Fix the login page · *Linear ENG* %%t42%%`

Update the phone app together with the PC: an older one shows the link's address in the title.

## Connecting

1. In Linear, open **Settings → Account → Security & Access** and make a personal API key. It needs permission to read
   and to write, since a tick changes the issue. If you can't make one, your workspace's admins may have turned that
   off for members: ask them.
2. In NotesBook, open **Settings → Google → Accounts**. Under **Linear**, paste the key and choose **Connect**. NotesBook
   tries it with Linear first, and keeps it only if Linear accepts it.

Your issues show at the next refresh, within a few minutes.

**Remove key** takes Linear out of the agenda. The key itself stays valid until you revoke it in Linear.

## Privacy

- The key is kept on this PC only, in `%LOCALAPPDATA%\notesbook-os\linear\key.json`, encrypted by Windows for your user
  like the Google sign-ins. It's never in the settings file, a settings export, the vault or `NotesBook.json`.
- The issues' numbers and titles are written in your daily notes, so they go wherever your vault syncs: your phone, a
  Git repository. Think about that if your work's issues are confidential.
- NotesBook talks only to Linear's API (`api.linear.app`).

## When something goes wrong

- **"Linear refused the API key"**, in the agenda's status line and on the tray icon: the key was revoked, or API keys
  were turned off for the workspace. Make a new one and enter it on the Accounts screen. What you ticked meanwhile is
  kept, and sent once Linear accepts the new key.
- **"Not sent to Linear yet"**: a tick is waiting, because Linear couldn't be reached or the key can only read. The next
  refresh tries again.
- **Without internet**, the issues stay in the agenda as they were.

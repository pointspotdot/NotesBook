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

NotesBook changes nothing in Linear but an issue's status, when you tick it or drag its card. Change its title, its day
or who it is assigned to in Linear.

## Where you see them

- **In the notebook:** in **Today** and on the **Tasks** page, with the team's name. **↗** opens the issue in Linear.
- **On the phone:** the same, as the PC last wrote them. A tick reaches Linear once the vault has synced and the PC has
  refreshed.
- **In Obsidian:** in the daily note's agenda, to tick there too. The issue's number is a link to its page:

  `- [ ] [ENG-12](https://linear.app/…) Fix the login page · *Linear ENG* %%t42%%`

Update the phone app together with the PC: an older one shows the link's address in the title.

## A note for each issue, and a board

This is off until you turn it on: in **Settings → Google → Accounts**, under **Linear**, choose **Make them** beside
**A note for each issue**. At the next refresh, a `Linear` folder in your vault gets:

- **A note for each open issue** assigned to you, and for each one you made and gave to someone else. Its properties say
  the title, the status (`state`), the team, who it is assigned to and when it is due.
- **A kanban board**, `Linear.base`, with a column for each status of your teams. It needs Obsidian 1.14 or later, with the
  **Bases** core plugin on.

**Drag a card** to another column, and the issue gets that status in Linear at the next refresh. Without internet, it waits
and goes later. If the status was also changed in Linear meanwhile, the card you dragged wins. With several teams on the
board, a card dragged to a status its team doesn't have goes back, and the agenda's status line says so.

- **What you write in a note is yours:** NotesBook only updates the properties, and of those only `state` goes to Linear.
  The issue's description and comments stay in Linear.
- **Done or canceled issues** leave the board after 14 days. Their notes stay.
- **Rename a note, or put it in a folder inside**, and it still follows its issue, by its `issue` property. A note you delete
  isn't made again.
- **The board is made once:** change it in Obsidian as you like. When a new status appears, it gets a column at the end.

To have the notes in another folder, change **Linear issues folder** in **Settings → Advanced → Folders and notes**. **Stop
making them** leaves the notes that are there.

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
  Git repository. With a note for each issue, so do the names of the people they are assigned to. Think about that if your work's issues are confidential.
- NotesBook talks only to Linear's API (`api.linear.app`).

## When something goes wrong

- **"Linear refused the API key"**, in the agenda's status line and on the tray icon: the key was revoked, or API keys
  were turned off for the workspace. Make a new one and enter it on the Accounts screen. What you ticked meanwhile is
  kept, and sent once Linear accepts the new key.
- **"Not sent to Linear yet"**: a tick or a dragged card is waiting, because Linear couldn't be reached or the key can only read. The next
  refresh tries again.
- **Without internet**, the issues stay in the agenda as they were.

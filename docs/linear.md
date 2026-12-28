# Linear

NotesBook can bring your [Linear](https://linear.app/) issues into your days: in the agenda with your tasks, on a board, in
your projects and in the weekly review. You can also make and change them from here. It works with or without a Google
account.

To begin, [connect it](#connecting). The issues then show in the agenda. The [notes and the
board](#a-note-for-each-issue-and-a-board) are off until you turn them on.

## What it does

- **Which issues:** those assigned to you that are **in progress**, or **due today or earlier**. The others stay in
  Linear. An issue given to someone else leaves your agenda.
- **Ticking** an issue moves it to its team's first *completed* status in Linear. Unticking it moves it back to the
  team's first *unstarted* status (Todo, usually).
- **Done or canceled in Linear:** an issue completed there shows as ticked for the rest of the day, then leaves the
  agenda. A canceled one leaves it at once.

NotesBook makes the issues you ask for. In the others it only changes the status, when you tick one, drag its card or choose
another, who it is assigned to, when you give it to someone, and its date and priority, when you change them. It also
sends the description and the comments you write in an issue's note. Its title is changed in Linear.

## Connecting

1. In Linear, open **Settings → Account → Security & Access** and make a personal API key. It needs permission to read
   and to write, since a tick changes the issue. If you can't make one, your workspace's admins may have turned that
   off for members: ask them.
2. In NotesBook, open **Settings → Accounts → Linear**, paste the key and choose **Connect**. NotesBook
   tries it with Linear first, and keeps it only if Linear accepts it.

Your issues show at the next refresh, within a few minutes.

**Remove key** takes Linear out of the agenda. The key itself stays valid until you revoke it in Linear.

## Where you see them

- **In the notebook:** in **Today** and on the **Tasks** page, with the team's name. **↗** opens the issue in Linear.
- **On the phone:** the same, as the PC last wrote them, and all of them in the section with the issues' notes. A tick reaches Linear once the vault has synced and the PC has
  refreshed.
- **In Obsidian:** in the daily note's agenda, to tick there too. The issue's number is a link to its page:

  `- [ ] [ENG-12](https://linear.app/…) Fix the login page · *Linear ENG* %%t42%%`

Update the phone app together with the PC: an older one shows the link's address in the title.

## Making a new issue

- **In the notebook:** in **Tasks**, choose **Linear** as the list when you add a task. In the section with the issues'
  notes, choose **New issue**. The issue is yours unless you choose someone else, and Linear has it at once.
- **On the phone:** tap **+**, in **Today**, in **Tasks** or in the section with the issues' notes, and choose **Linear
  issue**. It's written in the day's note as in Obsidian, and the PC makes it once the vault has synced.
- **In Obsidian:** write a task with `#linear`, in any note:

  ```md
  - [ ] Fix the menu #linear
  - [ ] Fix the menu #linear/eng @Ana 📅 2026-12-30
  ```

  The second one names the team by its key in Linear (`ENG`), gives the issue to someone and sets the day it is due. With
  only one team, you don't need the key. The name goes right after the tag.

A line in Obsidian waits until its note has been left alone for a minute, or for the refresh after that, so that you can
finish writing it. Then it gets the issue's link, and its tick and the issue's follow each other. Keep the `#linear`: it is
what joins them. Deleting the line leaves the issue in Linear.

If the team or the person isn't clear, no issue is made, and the agenda's status line says why. Without internet, the line
waits. An issue without a day shows in your agenda once it is in progress.

**If you already use `#linear` for something else,** know that every open task with it becomes an issue once Linear is
connected.

## Changing an issue's state

A tick only says that an issue is done. For the other states (In Progress, In Review and any others your team has), choose
**Change** beside the issue in **Today** or **Tasks**, in the notebook, and then **Change state**. Linear is changed at once.
On the phone, tap the state in the issues' section; it goes with the next refresh. In Obsidian, use the
board below, or the `state` in the issue's note.

## Changing the date and the priority

- **In the notebook:** in **Today** or **Tasks**, choose **Change** beside the issue, and then the priority, **Due date** or
  **No date**. Linear is changed at once. On the **Linear issues** page (below), both are under each issue's title.
- **On the phone:** open the issue's note, and tap the priority or the date at its top. It goes once the vault has synced.
- **In Obsidian:** in the issue's note (below), change `due` or `priority`. The priority is `Urgent`, `High`, `Medium` or
  `Low`. Empty either one to take it off. It goes at the next refresh.

A day or a priority that Linear doesn't have goes back to what it was, and the agenda's status line says so. An issue due
later than today leaves today's agenda, unless it is in progress.

## Giving an issue to someone else

- **In the notebook:** beside the issue, in **Today** or **Tasks**, choose **Change**, **Assign to** and then the person. Linear is
  changed at once.
- **In Obsidian:** type `@` and the name at the end of the issue's line in the agenda. It goes at the next refresh:

  `- [ ] [ENG-12](https://linear.app/…) Fix the login page · *Linear ENG* %%t42%% @Ana`

- **In the issue's note** (below): change `assignee` to the other person's name. On the phone, tap **Person** at its top.

The first name is enough when only one person in the team has it. If no one has that name, or more than one person does,
nothing changes, and the agenda's status line says so until the next refresh. The person has to be a member of the issue's team in Linear.

An issue given to someone else leaves your agenda. If you made it, or it has a note, it stays on the board below. The phone
app doesn't have the list of people: it offers the names your issues already have, and you can write another.

## A note for each issue, and a board

This is off until you turn it on: in **Settings → Accounts → Linear**, choose **Make them** beside
**A note for each issue**. At the next refresh, a `Linear` folder in your vault (`📋 Linear`, where
the other folders have icons) gets:

- **A note for each open issue** assigned to you, and for each one you made and gave to someone else. Its properties say
  the title, the status (`state`), the team, who it is assigned to, when it is due and its priority.
- **A kanban board**, `Linear.base`, with a column for each status of your teams. It needs Obsidian 1.14 or later, with the
  **Bases** core plugin on.

**Drag a card** to another column, and the issue gets that status in Linear at the next refresh. Without internet, it waits
and goes later. If the status was also changed in Linear meanwhile, the card you dragged wins. With several teams on the
board, a card dragged to a status its team doesn't have goes back, and the agenda's status line says so.

### In the notebook

The section with the notes opens on a page of its own, **Linear issues**. The three buttons at the top choose how it looks:

- **Groups:** the issues under each state they are in.
- **List:** all together, those due first at the top.
- **Columns:** a column for each state, and you drag the issues between them, as in Obsidian.

![The issues in columns, one for each state](images/linear.png)

In **Groups** and **List**, each issue also has a menu with its state. In all three, its priority and date can be changed on
it. What you change goes to Linear, and without internet it goes later. This page is for a folder at the top of the vault, as `Linear` is, not for one inside another.

### On the phone

The section with the notes shows the issues under each state they are in. Tap the state beside an issue to give it another,
and its title to open its note, where the priority, the date and the person are too. An issue you make on the phone is
under **On their way to Linear** until the PC makes it. The app has no access to the internet: what you change is written in
the note, and the PC sends it.

### Good to know

- **What you write in a note is yours:** NotesBook only updates the properties, and of those only `state`, `assignee`,
  `due` and `priority` go to Linear. The description and
  the comments have their own parts (below).
- **Done or canceled issues** leave the board after 14 days. Their notes stay.
- **Rename a note, or put it in a folder inside**, and it still follows its issue, by its `issue` property. A note you delete
  isn't made again.
- **The board is made once:** change it in Obsidian as you like. A new status in Linear gets a column at the end. A board
  made before the notes had a priority doesn't show it: add it under **Properties** in the board.

To have the notes in another folder, change **Linear issues folder** in **Settings → Advanced → Folders and notes**. **Stop
making them** leaves the notes that are there.

## The description and the comments

Each issue's note also gets three parts at the end, below anything you wrote there. They are the same in Obsidian and on
the note's page in the notebook:

- **Description:** Linear's, and you can change it. It goes to Linear at a refresh, once you have left the note alone for
  about a minute.
- **Comments:** Linear's, only to read: the last 50, each with its answers. They follow Linear at each refresh.
- **New comment:** in Obsidian, write it there and tick **Send to Linear**. Nothing goes before you tick it, since others
  will read it. In the notebook there is a box for it at the end of the page, and it goes at once.

What to know about them:

- **If the description also changed in Linear** meanwhile, Linear's stays and yours is kept right below it, so that you can
  put the two together. The agenda's status line says so.
- **An emptied description is put back.** To take one off, do it in Linear.
- **Take a part out of a note,** with its two `%%` lines, and it isn't put back.
- **A finished issue's** parts stay as they were, but what you write in them still goes.
- **Pictures** put in Linear don't show in the note: they need your sign-in there.
- **Code that Obsidian plugins would run** (such as `dataviewjs`) is only shown, since others can write in your issues.

The parts hold what your colleagues write in Linear, so it's also in your vault and wherever you sync it.

## In the weekly review

[The weekly review](how-it-works.md#the-weekly-review) lists your issues completed in its week, under **Finished in
Linear**: in the note, on the week's page in the notebook and in the phone app. Canceled ones and other people's aren't
there. To leave the part out, untick it in **Settings → Weekly review**.

## Your projects and their issues

A [project](projects.md) of yours can show the open issues of a project in Linear. On its card in the notebook, choose
**Link to Linear** and then the project. In Obsidian, add the property `linear` to its note, with the project's address in
Linear, or its name:

```yaml
status: in progress
linear: https://linear.app/example/project/new-site-0a1b2c3d4e5f
```

At the next refresh the note gets a **Linear** part at the end, with everyone's open issues in that project: up to 20,
those in progress first. The notebook's card shows how many there are and the first three. The part can be moved in the note.
If you delete it, it isn't put back.

- **Only paused projects and those in progress** are updated. A finished one stays as it was.
- **To unlink it,** delete the property: the part is emptied.
- **When a project counts as stalled:** without an **Updates** section, any change to the note counts as moving, so a
  change in its Linear issues does too.

## Privacy

- The key is kept on this PC only, in `%LOCALAPPDATA%\notesbook-os\linear\key.json`, encrypted by Windows for your user
  like the Google sign-ins. It's never in the settings file, a settings export, the vault or `NotesBook.json`.
- The issues' numbers and titles are written in your daily notes, so they go wherever your vault syncs: your phone, a
  Git repository. With a note for each issue, so do the names of the people they are assigned to. Think about that if your work's issues are confidential.
- NotesBook talks only to Linear's API (`api.linear.app`).

## When something goes wrong

- **"Linear refused the API key"**, in the agenda's status line and on the tray icon: the key was revoked, or API keys
  were turned off for the workspace. Make a new one and enter it on the Linear screen. What you ticked meanwhile is
  kept, and sent once Linear accepts the new key.
- **"Not sent to Linear yet"**: a tick or a dragged card is waiting, because Linear couldn't be reached or the key can only read. The next
  refresh tries again.
- **Without internet**, the issues stay in the agenda as they were.

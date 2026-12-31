# Using NotesBook in Obsidian

You can do your day in Obsidian and leave NotesBook working behind it. This guide says what it does there, what you can type,
and what to leave alone. The names of folders, properties and lists here are the usual ones; yours may differ.

If Obsidian isn't set up yet, begin with **Settings → Obsidian**, in the notebook: see [Obsidian
settings](obsidian-settings.md).

## How the two work together

Obsidian and the notebook open the same files, so there is nothing to import. NotesBook goes over them every few minutes
while the PC is on: it reads what you changed and fills in what is its own. Obsidian shows it by itself.

- **What you type is sent at the next refresh**, up to five minutes later. To send it now, right-click the icon next to the
  clock and choose **Refresh now**.
- **Obsidian can be closed.** NotesBook doesn't need it open.
- **When something needs you**, a line that begins with ⚠️ says so at the top of the day's agenda.

## Your day

Today's daily note is made for you, from your template. Open it from **Home**, or with Obsidian's **Open today's daily note**.

- **Habits** are the properties at the top. Tick a box, or write a number. The ones your phone fills in, such as the steps, you
  can leave.
- **The agenda** has the day's events and tasks. Tick a task there, and it is done in Google Tasks or Linear too. An event
  with a note has a link to it. A birthday is there on its day when the person's note has it in `birthday`, as `17/11` or
  `17/11/1990`.
- **What you read, watched, played or listened to** goes in the lists `reading`, `watching`, `playing` and `listening`. Write
  a link, such as `[[Dune]]`: if there is no note with that name, NotesBook makes one and looks up its cover and details.
- **What you worked on** goes in `making`, as a link to the project.
- **What you cooked** goes in `cooking`, as a link to the recipe. Add the property the first time, as a list.
- **Your own words** go anywhere below the agenda.

A day you were ill or away doesn't have to break your streaks: add the property `rest` to that day's note and tick it.

## What you can type

| To do this | Type this | Where |
|---|---|---|
| Make a task in Google Tasks | `- [ ] Buy light bulbs #gtask/home` | Any note |
| Give it a day | `📅 2026-12-30`, at the end of the line | The same line |
| Add to a list you sync | `- [ ] Clean the fridge` | The list's note, in the `Tasks` folder |
| Make an issue in Linear | `- [ ] Fix the menu #linear` | Any note |
| Give an issue to someone | `@Ana`, at the end of the line | The agenda |
| Say who a task or an event is with | `@[[Ana]]`, after its words | The agenda, a list's note, or a task in any note |
| Say that you read a book | `[[Dune]]` | `reading`, in the day's note |
| Say that you worked on a project | `[[Scarf]]` | `making`, in the day's note |
| Say that you cooked a recipe | `[[Tomato soup]]` | `cooking`, in the day's note |
| Rest from your habits for a day | `rest`, ticked | The day's properties |

In `#gtask/home`, `home` is the tag of the list, chosen in **Settings → Accounts → Google → Tasks**. NotesBook adds a code such as
`%%t12%%` at the end of a task's line. Leave it there: it is how it knows which task it is.

**Deleting a line completes the task** in Google, in a list's note, and so does taking the tag off a task. In
Linear, the issue stays. See [Two-way task sync](how-it-works.md#two-way-task-sync) and [Linear](linear.md).

## Properties you can change

NotesBook reads these at each refresh:

- **In a project:** `status` is `in progress`, `paused` or `finished`. Only those in progress show in your day. When you finish
  one, NotesBook writes the date.
- **In a book, a film or a game:** `status`, `start`, `end` and `rating`. With an `end`, the status follows by itself.
- **In a Linear issue:** `state`, `assignee`, `due` and `priority`.
- **In the habits note:** your targets, such as `water_goal`.

## Boards and lists

These open as notes and need no community plugin, only Obsidian's own **Bases**:

- **Your projects:** choose **Make a board in Obsidian** in the notebook's Projects section. Drag a card, and the project's
  status changes. See [A board in Obsidian](projects.md#a-board-in-obsidian).
- **Your Linear issues:** `Linear.base`, once the notes for the issues are on. Drag a card, and Linear follows. See [A note for
  each issue, and a board](linear.md#a-note-for-each-issue-and-a-board).
- **Your books, films and games:** `Media.base`, with the covers, a view for each type and one for what is recent. The **Vault check** offers to make it.

The two boards need Obsidian 1.14 or later, and the covers 1.9 or later. The lists in **Home**, in the media notes and in
the projects use the **Dataview** plugin, and the habits' heatmaps use **Heatmap Tracker**.

## The reviews

The weekly review is a note in your `Reviews` folder. Under each stalled project you can write after **Update:**, or tick
**Pause** or **Finish**, and the project's own note changes at the next refresh. The rest of the template is yours, to write
and tick as you like.

## What to leave alone

NotesBook writes only between its own lines, which come in pairs:

```
%% vault-sync:start agenda %%
…
%% vault-sync:end agenda %%
```

- **Don't write between them.** What is there is written again at each refresh, and your words would be lost. Ticking
  a box is fine, and so is what this guide says you can type there.
- **You can move a pair** to another place in the note, with all that is between.
- **If you don't want a part,** delete both lines and what is between them. It isn't put back in that note. To leave it out
  of the new ones too, take it out of the template.
- **Keep the properties that identify a note,** such as `event_id` and `issue`. With them you can rename the note or move
  it, and NotesBook still finds it.
- **Leave "Open daily note on startup" off,** in Obsidian's **Daily notes**. NotesBook makes the day's note.
- **To rename a folder that NotesBook uses,** do it in the notebook, under **Settings → Appearance**, so that its settings
  follow. If you rename it in Obsidian, change it in **Settings → Advanced → Folders and notes** too.

## What is only in one of them

**Only in Obsidian:** your plugins, the graph, and encrypted notes.

**Only in the notebook:** its settings, the pages made for each section, such as the shelf of covers, and changes that
reach Linear at once. In Obsidian they wait for the next refresh.

## Using only Obsidian

If you never open the notebook, choose **Only as a service, with Obsidian** in **Settings → Appearance**. NotesBook goes on
working, its window has only the settings, and its icon and notifications open Obsidian. See [Only as a service, with
Obsidian](settings.md#only-as-a-service-with-obsidian).

## On the phone

Obsidian on the phone opens the same vault, once your sync has brought it there. What you type reaches Google and Linear
after it gets back to the PC and the PC refreshes. See [Phone app](phone-app.md).

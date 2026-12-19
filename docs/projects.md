# Projects

A **project** is anything you put down and pick up again: a scarf, a course, a repair, a long read. NotesBook shows
the ones in progress in today's agenda, each with a line or two of where you left off, so picking one up starts with
the next step instead of searching for it.

## What makes a note a project

Any note in the vault, outside the templates folder, with:

- the property `status: in progress` (or `em curso`): while it's there, the note is in the agenda;
- a **Where I left off** section (or **Onde parei**): its first three filled lines show under the project's name.
  Labels with nothing after them (`Step:` left empty) and Obsidian comments are left out.

Change the status to `paused` or `finished` and it leaves the agenda at the next refresh. Nothing else is needed: a
kit's index note ([Kits](kits.md)) is a project too.

## Stalled projects

A project whose note hasn't changed for more than 30 days is listed in the weekly review, under **🧶 Stalled
projects**, with how long it's been and where you left off, so none stays "in progress" forever without a decision:

```markdown
- [[Projects/Scarf|Scarf]] · 45 days without changes
  - *Where I left off:* Second ball of wool · Row 40
  - [ ] Pause
  - [ ] Finish
```

- **Pause:** tick it, and at the next refresh NotesBook sets the project's `status: paused`.
- **Finish:** sets `status: finished` and `finished:` to today, so the month's review counts it as finished.
- **Carry on:** leave both. Writing where you left off (or any change to the note) takes it off the list next week.

Once done, the box says so (`Paused · 19/12`), and it's done only once: taking the project up again by hand isn't
undone. The boxes work all week, in this week's review and last week's. They aren't part of the review's checklist: an
unticked one doesn't keep the review in the tray's list.

Any change to the note counts as moving, as Windows sees it (the file's last change). The days are set on the Vault
structure screen, under Weekly review.

## The template

The vault check offers to create a **Project** template in the templates folder (as an ℹ️ item: it's optional):

```markdown
---
category:
status: in progress
started: {{date:YYYY-MM-DD}}
finished:
---
# {{title}}

## Where I left off
Step:
Remember:

## Notes

## Photos
```

- `category` says what kind of project it is (crochet, woodwork, a course), so one folder can hold every kind and
  a Dataview block can group them.
- `started` and `finished` are days as YYYY-MM-DD, which Dataview can sort and filter.
- It's made in the language NotesBook is set to. The property names stay the same in every language: the agenda
  reads `status`.

Change it to suit a kind of project: a crochet project might have `pattern`, `materials` and `Row / round:` under
**Where I left off**. Keep `status` and the **Where I left off** heading, and it still shows in the agenda.

## Lists of projects

A hub note can list them with Dataview. Every project finished this year, newest first:

````markdown
```dataview
TABLE WITHOUT ID file.link AS "Project", category AS "Category", finished AS "Finished"
FROM "Projects"
WHERE status = "finished" AND finished AND finished.year = date(today).year
SORT finished DESC
```
````

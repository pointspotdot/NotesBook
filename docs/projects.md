# Projects

A **project** is anything you put down and pick up again: a scarf, a course, a repair, a long read. NotesBook shows
the ones in progress in today's agenda, each with a line or two of where you left off, so picking one up starts with
the next step instead of searching for it.

## What makes a note a project

Any note in the vault, outside the templates folder, with:

- the property `status: in progress` (or `em curso`): while it's there, the note is in the agenda;
- a **Where I left off** section (or **Onde parei**): its first three filled lines show under the project's name.
  Labels with nothing after them (`Step:` left empty) and Obsidian comments are left out;
- optionally, an **Updates** section (or **Atualizações**): a log of what you did, one dated line each, the latest at
  the top. The agenda shows the latest one above where you left off:

  ```markdown
  ## Updates
  - 2026-12-19 · Finished the second ball of wool
  - 2026-12-02 · Row 40, changed needles
  ```

  Projects made before there was one: the vault check lists them, with the Project template, under **Projects have
  an Updates section** (an ℹ️ item), and its Fix adds the empty section after **Where I left off**, or at the end.

Change the status to `paused` or `finished` and it leaves the agenda at the next refresh. Nothing else is needed: a
kit's index note ([Kits](kits.md)) is a project too.

## The days you worked on it

The daily note has a `making` list for the projects you worked on that day, as links (`[[Scarf]]`) or plain text:

```yaml
making:
  - "[[Scarf]]"
  - "[[Woodworking course]]"
```

- **The project's days:** the Project template ends with a **📅 Days** block (it needs Dataview) that lists the daily
  notes whose `making` links the project. Projects made before it: the vault check lists them, with the template,
  under **Projects list the days you worked on them** (an ℹ️ item), and its Fix adds the block at the end.
- **Moving:** a day that links the project counts as it moving, so it doesn't show as stalled (below).
- **A habit:** a habit can follow the list (**Projects in the day's note**, on the Habits screen): it's ticked on a
  day with anything in it. See [Vault roles and habits](vault-roles-and-habits.md).
- **The reviews:** the weekly review lists the week's projects with their days (**🧶 This week's projects**), and the
  monthly and yearly reviews the days on each in the period (**🧶 Days on projects**).

The daily template gets the empty list from the vault check's Fix for the daily template, like any of its properties.

## Stalled projects

A project that hasn't moved for more than 30 days is listed in the weekly review, under **🧶 Stalled projects**, with
how long it's been, its last update and where you left off, so none stays "in progress" forever without a decision:

```markdown
- [[Projects/Scarf|Scarf]] · 45 days without changes
  - *Last update:* 4 Nov · Changed needles
  - *Where I left off:* Second ball of wool · Row 40
  - Update: 
  - [ ] Pause
  - [ ] Finish
```

- **Update:** write what you did after `Update:`. At the next refresh NotesBook adds it, dated today, at the top of the
  project's **Updates** section (making one if it has none), and the project leaves the list.
- **Pause:** tick it, and at the next refresh NotesBook sets the project's status to `paused` (`em pausa` in
  Portuguese, as the template says it).
- **Finish:** sets the status to `finished` (`acabado`) and `finished:` to today, so the month's review counts it.
- **Carry on:** leave them all; it's listed again next week.

Once done, the line says so (`Updated · 19/12`, `Paused · 19/12`), and it's done only once: taking the project up
again by hand isn't undone. This works all week, in this week's review and last week's. The boxes aren't part of the
review's checklist: an unticked one doesn't keep the review in the tray's list.

**Moving** is the last update in its **Updates** section, when it has one. Without one, any change to the note counts,
as Windows sees it (the file's last change). A later day whose `making` list links the project counts too. The days are set in **Settings → Weekly review**.

## The template

The vault check offers to create a **Project** template in the templates folder (as an ℹ️ item: it's optional):

````markdown
---
category:
status: in progress
started: "{{date:YYYY-MM-DD}}"
finished:
---
# {{title}}

## Where I left off
Step:
Remember:

## Updates
%% - YYYY-MM-DD · what you did: the latest at the top %%

## Notes

## Photos

## 📅 Days
```dataview
TABLE WITHOUT ID file.link AS "Day"
FROM "Daily"
WHERE contains(making, this.file.link)
SORT file.day ASC
```
````

- `category` says what kind of project it is (crochet, woodwork, a course), so one folder can hold every kind and
  a Dataview block can group them.
- `started` and `finished` are days as YYYY-MM-DD, which Dataview can sort and filter.
- It's made in the language NotesBook is set to. The property names stay the same in every language: the agenda
  reads `status`.

Change it as you like. Keep `status` and the **Where I left off** heading, and it still shows in the agenda.

## Types of project

In the notebook, **New note** in your projects' section asks for a type. The list has the types you already use, and
**+ Add a type…** makes another: give it a name and choose what its notes are like. You see what each one brings first.

| Its notes are like | Fields at the top | Where I left off | Parts |
| --- | --- | --- | --- |
| **Writing** | format, word goal, deadline | chapter or scene | Idea, Outline, Draft, Notes |
| **Course** | teacher, link, deadline | lesson | Lessons (to tick), Notes, To practise |
| **Crochet and knitting** | pattern, yarn, needle, for | row | Materials, Updates, Photos |
| **Painting** | technique, surface, size | step | References, Colours used, Updates, Photos |
| **Woodwork** | wood, measures, place | step | Materials, Cut list, Updates, Photos |
| **Simple** | | step | Updates, Notes, Photos |

The name is yours to choose: "Pottery" can start like a painting.

Each type is a note in your templates folder, such as `Project - Writing`, with its name in `category`. Change it there, in
the notebook or in Obsidian, and the next projects start that way. In Obsidian, insert it with the Templates plugin.
A template of your own counts as a type too, when it has a `status` and says a `category`.

To change a project's type, choose another in **Type**, at the top of its note. If notes of that type have more fields or
parts, NotesBook offers to put them in. What you wrote stays as it is.

On the phone, you choose among the same types. New ones are made on the PC.

## A board in Obsidian

**Make a board in Obsidian**, at the top of your projects' section in the notebook, makes a kanban board: a card for each
project and a column for each status. The link then opens it in Obsidian. It needs Obsidian 1.14 or later, with the
**Bases** core plugin on, and no other plugin.

- **Drag a card** to another column and the note's `status` changes. The notebook shows it there too.
- **Dragged to finished**, the project gets the day in `finished` at the next refresh, for the monthly review. Dragged
  back, it loses it. This also happens when you type the status by hand.
- **Notes in the folder without a status** are in a column of their own.
- **A new status of your own** needs its column: Obsidian shows only the ones listed. Add it there, in the view's
  **Group** menu.

The board is a file in the projects' folder, such as `Projects.base`. It is made once: change it in Obsidian as you
like. To start again, delete it and make another.

## Issues in Linear

With [Linear](linear.md#your-projects-and-their-issues) connected, a project can show the open issues of a project there: choose
**Link to Linear** on its card, or add the property `linear` to its note.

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

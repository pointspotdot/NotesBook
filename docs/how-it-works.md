# How NotesBook works

Every few minutes while the PC is on (every 5 by default; set on the General screen), NotesBook refreshes the vault.
The paths below are the defaults; yours are set under Folders and notes (see [Vault roles and
habits](vault-roles-and-habits.md)).

## What a refresh does

1. **Creates today's daily note** from its template, if it doesn't exist yet (the phone app may have made it first),
   or fills it if it's there but empty (Obsidian can make an empty one when it can't read the template yet). Never for
   other days. If a conflict copy of today's note exists, it waits.
2. **Creates this month's monthly notes** (the training log, the health note) from their templates, if they don't
   exist, or fills them if they're there but empty (Obsidian makes an empty one when you follow a link to it first).
   Only the current month; a note with anything in it is never touched, and folders are never created.
3. **Sets the automatic habits** in today's note and the past 7 days' (see [Vault roles and
   habits](vault-roles-and-habits.md)).
4. **Creates and updates notes for calendar events** in the next 14 days.
5. **Sends ticks to Google:** a task ticked or unticked in the agenda of any of the last 14 days' notes is completed or
   reopened in Google Tasks.
6. **Syncs the task lists** both ways with their notes and with tagged tasks.
7. **Fills today's agenda:** today's events, the tasks due today or overdue, the projects in progress, and what
   you're reading, watching or playing.
8. Once a week, on Sunday unless you choose another day, **makes the weekly review**.

Past days' agendas are never rewritten, but ticks in them are still sent. The settings are read again before every
refresh, so changes take effect without restarting.

## The agenda

Between `%% vault-sync:start agenda %%` and `%% vault-sync:end agenda %%` in the daily note, one callout with the
day's events and its tasks side by side (with the snippet: two columns, one on a phone or a narrow window):

```markdown
⚠️ NotesBook: 1 tick not sent to Google yet
> [!calendar|day] 📅 Agenda · 3 events · 1 overdue · 1 task
> **📅 Events**
> - **all day** · Sam's birthday · *Personal*
> - ~~**09:00–10:00** · Dentist · *Personal*~~
> - ▶ **18:00–19:30** · [[Inbox/2026-12-02 Book club|Book club]] · *Events*
>
> <b class="nb-col">Overdue</b>
> - [ ] Renew the passport · *Personal* · 28 Nov %%t3%%
>
> **✅ Tasks**
> - [ ] Water the plants · *Home* 🔁 %%t5%%
> - [x] Buy batteries · *Personal* %%t7%%

> [!quote|progress small] ⏳ In progress · 2
> |  |  |
> |:-:|:-:|
> | ![\|80](https://…/a.jpg)<br>**[[Media/Books/Piranesi\|Piranesi]]**<br>*reading* · 12 days | 🧶<br>**[[Projects/Scarf\|Scarf]]**<br>*making* · 17 Dec |
>
> 🧶 **[[Projects/Scarf|Scarf]]**
> - Step: 12
```

- **The status line** at the top appears only when something needs attention: conflict copies, ticks not yet
  sent, accounts that must sign in again, missing templates or folders, habit targets missing from the habits note,
  values typed over an automatic habit, no connection to Google. The same goes to the log and the tray icon.
- **Without Google** (no internet, for example), the events and tasks stay as they were, ticks included, and the
  status line says since when; what's in progress is still brought up to date. NotesBook tries again sooner, after
  1, 2, 4… minutes.
- **Events** that are over are struck through, and the next one is marked ▶, as of the last refresh. An event with a
  note links to it.
- **An event that is there twice** is shown and counted once, here, in the Home and in the reviews: the same title, start
  and end, in one calendar or in two. With two, the line has both names: `Yoga · *personal, Book Club*`. Nothing changes
  in Google Calendar.
- **Birthdays** in the notes of your people folder are among the events on their day, with 🎂 and the age when the note
  has the year: `**all day** · [[People/Ana|🎂 Ana turns 34]] · *Birthdays*`. Nothing goes to Google Calendar. When one of
  your calendars has that birthday as an all-day event already, with the same name, only that one shows.
- **People:** `@[[Ana]]` after an event's title, `Dentist @[[Ana]] · *Personal*`, says who it's with. NotesBook keeps it
  on that line, and gives it to the next times of an event that repeats; `@1×` after the names keeps them for this time
  only. Nothing is written in Google Calendar, and its guests aren't read. The person doesn't count as having been there
  until you say so, in **Who with**.
- **Tasks:** overdue first, then today's, and in each the ones done go to the end at the next refresh. 🔁 marks a task from a list synced as recurring. `%%t7%%` is a short task
  ID, hidden in reading view. Ticking works inside the callout, on the PC and the phone.
- **In progress:** what the day is on, as small cards in one callout: the notes its lists link to. Media: the media
  notes in `reading`, `watching`, `playing` and `listening` (whatever their status: a book finished that day too), the
  five most recently started, each with its cover (from its card), status and how long since its `start`; the heading
  counts them all. Projects: those in `making` that are in progress (a note with the property
  `status: in progress`, or `em curso`, except in the templates folder), each with 🧶 and its last update's day. The
  Home shows everything in progress. Under
  the cards, each project's last update and up to three filled lines of its **Where I left off** section (or **Onde
  parei**), to pick it up from the daily note. Change the status to `paused` or `finished` and it leaves at the next
  refresh. Nothing listed, no callout. See [Projects](projects.md), with a template to start from.

## The top of the daily note

Between `%% vault-sync:start day %%` and `%% vault-sync:end day %%`, above the agenda, a callout with the day and its
week; links to the day before and after (those that have a note) and to the notes of the month and the week (the
same as the Home's today: the monthly notes, `homeLinks` and the latest weekly review); each habit as a chip, done or
not, with its streak; and the notes a habit links to (the rune drawn, a book):

```markdown
> [!tip|today] 📔 Mon, 21 Dec · week 52
> - [[Daily/2026/12/2026-12-20|← 20 Dec]] · [[Health/2026-12 Training|Training]] · [[Reviews/2026-W51 Review|📝 2026-W51 Review]]
> - <span class="nb-habit nb-done">✓ Read 🔥3</span> <span class="nb-habit">○ Water</span>
>
> > [!quote|linked] Rune · [[Ansuz|ᚨ Ansuz]]
> > **Traditionally:** the voice, signals, messages.
```

It's written in today's note and yesterday's, so yesterday's gets its link to today and its habits' last values;
streaks are shown on today's only. A linked note that says something of itself gets a small card at the end: its `# `
title and its first paragraph under it (before any `##`), as a rune's note with its meaning; one without, or a name
in more than one place, stays a link in a line. A tarot or oracle card shows its picture there too (see
[Runes, tarot and other things you draw](notebook.md#runes-tarot-and-other-things-you-draw)). A habit with
[a note of its own](vault-roles-and-habits.md#habits) has a card with the day's part of it. A Daily template made by the vault check's Fix has the markers; in
your own, put these lines above the agenda's:

```
%% vault-sync:start day %%
%% vault-sync:end day %%
```

With the [notesbook-calendar.css](snippets/notesbook-calendar.css) snippet turned on, the habits are chips, and the properties NotesBook
keeps for itself (`_level`, `_manual`) are hidden at the top of the note, and the day's lists (`reading`, `watching`, `playing`, `listening`, `making`, and `cooking` once a day has it) always show, to fill in. With `cssclasses: [nb-auto-ticks]` in the Daily template, the true/false properties are hidden too, for habits NotesBook ticks itself (the top of the note shows them); leave it out if you tick a habit by hand there.
Only today's agenda is refreshed, so turn on Obsidian's **Automatically update internal links**: when you move or
rename an event note, Obsidian keeps the links in past days' notes right.

## Calendar events create notes

On the **Calendars** screen, each calendar has a rule for its events: **no notes**, **the inbox**, or **a folder**,
with one note per series or one per occurrence for recurring events.

**Title rules** send some of a calendar's events elsewhere: words the title contains or starts with, a folder, a
template, and one note per series or per occurrence. Case and accents don't matter. The first rule that matches wins;
other events follow the calendar's rule. **Preview the next 14 days** shows where each upcoming event would get its
note.

Events starting in the next 14 days get a note from the calendar event template, named like `2026-12-05 Dinner.md`
(or after the series, for one note per series). Past, cancelled and declined events get none.

```markdown
---
date: 2026-12-05
time: "20:00–21:00"
location: 12 Example Street
calendar: Events
event_id: abc123
event_status: scheduled
---
%% vault-sync:start evento %%
The event's description, as plain text.
(For a series: "### Next dates", the dates of the next 8 weeks, with moved and cancelled ones marked.)
%% vault-sync:end evento %%

## Notes
```

- **NotesBook's:** the six properties (only while those lines exist; a property you delete stays deleted) and the
  section between the markers, updated when the event changes in Google. **Yours:** everything else, never changed.
- **`event_status`:** `scheduled`; `cancelled` when the event is cancelled or deleted; `ended` when a series ends.
  Notes are never deleted or renamed.
- **Move and rename freely:** notes are found by `event_id`. If the vault's cloud folder keeps files online only, set
  the vault folder to always stay on this device, so finding a moved note doesn't download every note.
- **Delete a note** and it's never created again. Once an event has passed, its note is no longer updated.

## Appointments in the calendar

The appointments of the health section can be in a calendar too, both ways. On the **Calendars** screen, under
**Appointments**, choose the calendar and what its events start with, like `Appointment:`. Google then asks you to let
NotesBook add events: **Settings → Accounts → Google → Accounts**, **Grant permission**. Without a calendar chosen,
NotesBook only reads your events.

- **From NotesBook to the calendar:** an appointment from today on gets an event with the prefix, its day, hour and
  place. It can be made on the PC, on the phone or in Obsidian; the PC adds the event at its next refresh, once the note
  has been left alone for a minute. Without an hour, the event takes the whole day; with only the first hour, it takes
  one. What you want to ask, and the rest of the note, never go to Google.
- **From the calendar to NotesBook:** an event that starts with the prefix gets its note, named without it. The
  calendar is read a year ahead once an hour; appointments that repeat get each note 14 days before.
- **Afterwards**, the day, the hour and the place are the calendar's: change them there, and the note follows. If you
  cancel the event, the note says **cancelled** and keeps what you wrote.
- **Nothing is deleted for you:** without its note, the event stays in the calendar.

In Obsidian, make a note in the `Appointments` folder with these properties. `calendar: no` keeps it out of Google; the
others are written by NotesBook.

```markdown
---
date: 2027-01-14
time: 10:30–11:30
location: Square Clinic
---
```

## Workouts in the calendar

Your workouts can go to a Google calendar, planned and done. On the **Calendars** screen, under **Workouts**, choose the
calendar and what the events start with, like `Workout:` or an emoji. It can be the same calendar as the appointments' or
the period's. Google then asks you to let NotesBook add events: **Settings → Accounts → Google → Accounts**, **Grant
permission**. It only goes one way: nothing in the calendar changes your notes.

- **Planned:** the workouts of the [training plan](notebook.md#health) that have days, for the next two weeks. With an hour
  in the plan (`### Monday, Thursday 18:30 · Legs`, or `18:30–19:30`) the event is at that hour, for one hour unless you say
  when it ends; without one, it takes the whole day. Change the plan, and the events to come follow.
- **Done:** a planned workout gets a **✓** once it is in the training log. Done on another day of the week, its event moves
  there. Joined to what the phone recorded, it has the hours the phone says. One you didn't do stays as planned.
- **Not from the plan:** what the phone recorded in the last seven days, with its hours, from 30 minutes on (choose another
  number there), and what you wrote in the training log on days when the phone recorded nothing.
- **What you change in the calendar stays:** an event you move is only moved again if its plan changes or the workout is
  done at another time. One you delete isn't made again, unless you do that workout after all.

It happens at the PC's next refresh. Only the workout's name and its day or hours go to Google, never the exercises, the
energy or your words. In Obsidian, write the plan in the routines' note and the workouts in the training log, as always.

## Quick capture

A new note in the inbox, without opening Obsidian first:

- **On the PC:** the tray icon's menu → **New note in the inbox…**. A small window takes a title (optional) and a
  text: a link on the clipboard is put there for you. **Save and open** (or Ctrl+Enter) makes the note in the inbox
  and opens it in Obsidian. With the notebook on, the button is **Save**, and a notification says where the note is: click
  it to open it. Enter makes a new line.
- **On the phone:** share a link or a text to **NotesBook inbox**, or tap the widget's **＋**: see
  [The phone app](phone-app.md). It's made into a note at the PC's next refresh after it arrives.

The note is named after its title; without one, after the text's first line, a link's site and page, or "Quick note"
and the time. A name that's taken gets a number ("Gift ideas 2"). The weekly review counts it with the inbox's other
notes.

**A link to a book, film, series or game** makes a media note instead, when it's the capture's only link and there's
at most a line of other text with it:

- **The sites:**
  - StoryGraph and Goodreads: a book;
  - Letterboxd: a film;
  - Trakt and TMDB: a film or a series;
  - Backloggd and IGDB: a game.
- **The name:** the capture's title, or the page's title (without the site's name), or the words in the address.
  A year in brackets goes in `year`, and a book's "by …" goes in `creator`. A StoryGraph link with no title, and a
  page out of reach, makes an inbox note as before.
- **The note:** made from the Media template, next to the other notes of its type (Media/Films, say, when that's
  where the films are), with `link` and the status `want`. Its card is filled at the refresh, as any media note's.
- **A note with that name already:** no second one is made. It gets the link if it has none, and the tray opens it.

**A link to a tabletop game being played** (YouTube, Twitch) makes a liveplay's note, or adds the episode to it: see
[Liveplays](#liveplays).

## Two-way task sync

On the **Tasks** screen, choose which Google Tasks lists to sync, each with a tag and a note in the tasks folder:

```markdown
%% vault-sync:start tarefas %%
- [ ] Buy light bulbs 📅 2026-12-05 %%t40%%
- [ ] Clean the fridge 📅 2026-12-01 🔁 %%t31%%
- [x] Pay the electricity bill %%t12%%
    > The task's notes from Google (read-only)
%% vault-sync:end tarefas %%

## From other notes
%% vault-sync:start outras %%
- [ ] Call the plumber · [[Daily/2026-12-01|2026-12-01]] %%t41%%
%% vault-sync:end outras %%
```

- **In the list:** tick, edit the text or the `📅` date, **write a new line** (it becomes a task in Google), or
  **delete a line** (the task is completed in Google). Tasks created in Google appear here: open ones first, by date,
  then those completed in the last 7 days.
- **Delete a task:** write `- [-]` instead of `- [ ]`, in the list, in the day's agenda or on a tagged line. The next
  refresh deletes it in Google, without asking, and takes the line out; a tagged line stays in your note, as `- [-]`.
  In the notebook, a task has a bin, in Today and on the tasks' page, which asks first. One that repeats and a Linear
  issue have none. Without internet the mark waits. A task known to repeat, or
  one with subtasks, isn't deleted: the status line says so, and it's done in Google Tasks. Google doesn't tell
  NotesBook which tasks repeat, so mark their lists as recurring. A task you write here never counts as one that repeats,
  whatever its list.
- **Tagged tasks** anywhere else in the vault: `- [ ] Call [[Alex]] about the boiler #gtask/home 📅 2026-12-05`. On
  these lines NotesBook only changes the checkbox and the date, and adds the hidden ID at the end. Everything else is
  the task's title, kept exactly as you wrote it. Removing the tag completes the task. Lines in templates and inside
  `%% … %%` comments are never synced. They're listed under **From other notes**, with a link back.
- **Everywhere the same task:** the agenda, the list notes and tagged lines share the IDs, so a tick in any of them,
  or in Google, reaches all of them.
- **When both sides changed** between refreshes: a completed task stays completed; for the text and the date, Google's
  version wins, the status line says so, and the log keeps the vault's version.
- **Recurring tasks** (🔁): Google's Tasks API can't see or set repetition, so for lists marked as recurring only
  **ticks** go from the vault to Google; change their text or date in Google Tasks. A past day that Google no longer
  lists leaves the list note when there is a newer one, without being completed in Google.
- **Reopened tasks:** a task completed long ago, or completed by deleting its line, comes back to the list note if
  it's reopened in Google Tasks (by hand, or by a tool that reopens a task when there's something new to do).
- **Subtasks** aren't synced: they stay in Google Tasks, and the status line mentions them.
- **People:** `@[[Ana]]` after a task's words says who it's with, in any of its places:
  `- [ ] Return the book @[[Ana]] 📅 2026-12-05`. The others follow at the next refresh, and Google never sees it. For a
  task in a list marked as recurring, the people stay for the next times, by the list and the title. `@1×`, or `@1x`,
  after them says that they are only for this time.

Other lists, and accounts with **Tasks** off, are never written to.

## The weekly review

On Sunday from 06:00, or on the day and hour you choose, NotesBook makes the week's review, `Reviews/2026-W49 Review.md` (the ISO week), from the weekly
review template. The template's checklist is yours; between its `review` markers NotesBook writes a summary of the
week, kept current until Sunday ends, in callouts the [notesbook-calendar.css](snippets/notesbook-calendar.css) snippet
styles like the Home's:

- **📊 The week:** the week gone by as day cards, like the Home's calendar: each day links to its note, with how much
  of the habits it did (○◔◑◕●), 🔨 when a project moved, 📅 its events and ✅ the tasks done. Above them, the week's
  numbers: tasks done, events, and the days whose daily note has something you wrote (anything outside its
  properties, NotesBook's sections and headings), like "✅ 12 tasks done · 📅 9 events · ✍️ 5/7 days written". When
  Google can't be read, only the days written;
- **☑️ Finished in Linear:** with [Linear](linear.md) connected, your issues completed in the week, each with its link and
  its day. Only when there are some;
- **🧹 To clear:** the inbox and each calendar's notes folder, with how many notes wait in each, and the overdue tasks
  from every synced account;
- **📅 Next week:** a line a day with its events (their times, linked to their notes) and the birthdays; an event with the same title
  and times on four days or more is listed once, after the days ("🔁 18:00–18:15 Call · every day");
- **🧶 Stalled projects:** the projects in progress whose note hasn't changed for more than 30 days (see
  [Projects](projects.md)), the longest first, each with its last update and where you left off, a field to write an
  update (NotesBook adds it to the project's log) and two boxes, **Pause** and **Finish**, that set its status. Only
  when there are some; plain lines, not a callout, so the boxes and the field work;
- **🎯 Habits:** each habit's week at a glance: a character a day (a bar as high as the day's value for a number
  habit, ✓ or · for the others), the days done, a number habit's average (over the days filled in), and the days done in a row up to today
  (for a habit with a weekly goal, whether the week met it and the weeks in a row that did),
  like "Steps `▂▅▇▃█▆·` 4/7 · avg 7940 · 3 days in a row" or "Read `✓✓·✓✓✓·` 5/7";
- **🎬 This week:** the week's media and projects as cards, once each: the titles in the daily notes' `reading`,
  `watching`, `playing` and `listening` (and the older `media`), with on how many days; the media notes started or
  finished in the week (by their `start`, or their `end` with a finished status), with their cover and ▶️ started or
  🏁 finished; then the projects in the daily notes' `making` list, with 🧶 and their days.
In **Settings → Weekly review** you choose the day (Friday to Monday) and the hour, which of these parts it has, or
**Never** to have none made. Made on Friday or Saturday, it's kept current until Sunday ends; on Monday, it's about the week
before. The notebook and the phone app show it as [the week's page](notebook.md#the-weeks-page).

A review that exists is never made again, and past weeks never get one: if the PC is off from the hour chosen until the
week ends (on Monday, until the day ends), that week has no review. With no reviews folder set, there's no review.

**Ticked on the phone while the PC refreshed it:** the vault's sync may keep both versions, the phone's as a conflict
copy next to the review (`2026-W51 Review.sync-conflict-….md`). At the next refresh NotesBook ticks in the review
every box ticked in the copy, and fills in a stalled project's Update field written there. Then it moves the copy out
of the vault, to the conflict-copies folder in its state folder. A copy with a line of yours that the review doesn't
have stays where it is, and the agenda's status line names it. This holds for every note in the reviews folder.

## The monthly and yearly reviews

In the first 7 days of a month, NotesBook makes the review of the month that ended, `Reviews/2026-11 Review.md`, from
the monthly review template; in January, also the year's, `Reviews/2026 Review.md`, from the yearly review template.
Each goes in the reviews folder, and each is on when its template is set (in **Settings → Weekly review**). As in
the weekly review, the template's own sections are yours, and between its `review` markers NotesBook writes a summary,
kept current during those 7 days, so a late phone sync for the last day still gets in. As in the weekly review, it's
in callouts the [notesbook-calendar.css](snippets/notesbook-calendar.css) snippet styles like the Home's:

- **📊 The month (or the year) at a glance:** its numbers (tasks done, events, and the days whose daily note has
  something you wrote), its busiest days (for a year, months), then its days as cards, a row a week from Monday, like
  the Home's calendar: each links to its daily note, with how much of the habits it did (○◔◑◕●), 🔨 when a project
  moved, 📅 its events and ✅ the tasks done. A year shows its twelve months as cards instead, each with its habits on
  average and its counts, linking to the month's review when there is one;
- **🎯 Habits:** each habit at a glance, a character a day for a month (as in the weekly review) or a bar a month for
  a year, as high as the share of days done (· for a month with no daily notes). Then the days done, a number habit's
  average, and its longest run of days done, like "Read `✓✓✓·✓✓✓·✓✓…` 18/30 · best 6 days in a row" (for a habit
  with a weekly goal, the whole weeks in the period that met it, and the longest run of them). When your daily notes
  began inside the period, the days count from the first one, and the numbers at the top say since when;
- **✅ Tasks done:** the tasks completed in the period, by list, from every account that syncs tasks (for a year, also
  the month with the most). A task ticked in a note counts once it has been sent to Google; with no account syncing
  tasks, there's no such part;
- **🧶 Projects:** the notes whose `started` or `finished` date is in the period (as the Project template has, see
  [Projects](projects.md)), and how many projects are in progress now. Under them, **🪡 What moved:** the lines of
  every project's **Updates** section dated in the period, by project, the newest first (for a year, how many each
  project had; any project counts, in progress or not, so one finished that month shows its last steps too); and
  **🧶 Days on projects:** the projects in the daily notes' `making` list, with the days on each, the most first. Each
  only when there are some;
- **🎬 Media finished:** the media notes finished in the period (their status says so and their end date is in it),
  with how many of each type in the heading ("3 books · 2 films"), as cards: the cover (from its card, see
  [A title's card](#a-titles-card)), the title, which opens its note, and the type;
- **🎲 Sessions played:** the TTRPG sessions in the period, by game. Only when there are some.
Like the weekly review, a review that exists is never made again, and once the first 7 days are past, a month that
has none doesn't get one.

## The month's health

A monthly note (Folders and notes, Monthly notes) with `%% vault-sync:start health %%` and `%% vault-sync:end health %%`
in its template gets, between them, the month's health, kept current through the month and its first 7 days after
(for the last day's phone sync). In callouts the [notesbook-calendar.css](snippets/notesbook-calendar.css) snippet
styles like the Home's:

- **💪 The month:** the days with a workout, the steps a day and the sleep a night on average, then the month as
  cards, a row a week from Monday: each day links to its daily note, with 🏃 for a workout (in the training log, or
  recorded by the phone), 👣 its steps in thousands and 😴 its hours of sleep (from the phone app's files);
- **🏋️ Workouts:** a line a day with one, the newest first: the training log's routine (`### 2026-12-02 · Routine A`)
  and the phone's workouts ("Walking 17 min");
- **🎯 Habits:** the health habits' month, as in the monthly review: those the phone or the training log fill in, and
  the number habits (like water);
- **💊 Medication:** with a medication note set (Monthly notes, Medication note), the changes dated in the month,
  from its `### 2026-12-03 · Started …` lines.

A note in the monthly note's folder, or the one above it (like a health hub), can have two more sections:

- between `%% vault-sync:start health-now %%` and `%% vault-sync:end health-now %%`, the last 7 days as the same
  cards (today in bold) with their numbers, and the health habits as chips, done today or not, with their streaks
  (as at the top of the daily note);
- between `%% vault-sync:start month-links %%` and `%% vault-sync:end month-links %%`, this month's notes as cards:
  the monthly notes (📓, a health note with its days with a workout), the training log (🏋️, its sessions and time),
  and the phone app's files (👣 steps a day, 😴 sleep a night), those that exist.

### The training log's month

A training log (Folders and notes, Training log) whose template has `%% vault-sync:start training %%` and
`%% vault-sync:end training %%` gets, between them, the month's sessions and time: by type (the most first), by week
(from Monday, within the month), and last month's to compare. A day the phone recorded counts its workouts; the log's
entries count on the other days, so a workout written down and recorded is one session.

Below the markers, NotesBook adds an entry for each day gone by that the phone recorded a workout and the log has
none, in the log's order (the newest at the top), ready for your notes:

```markdown
### 2026-12-09 · Walking 60 min
Energy: /5
```

Each day's entry is made once: delete it and it stays deleted, and NotesBook never changes what you write. As an
entry of the log, it ticks a habit that follows the training log, as the phone's workout already does. With the cycle
read (below), the entry also has the cycle's day: `Energy: /5 · Cycle: day 12`.

### The menstrual cycle

Off until you turn it on (Folders and notes, Cycle). To take it away again, choose **Hide** beside **Cycle** on the health
page, or **Hide the cycle** in the same settings: nothing about it shows on the PC, on the phone or in the notes NotesBook
writes from then on. The days in your notes stay, and so do your choices, for when you show it again. The days
of the period come from:

- **the daily notes:** a property you name (like `period`), any value in it (`true`, `light`, `heavy`…) but empty,
  `false`, `no` or `0` making the day one of the period;
- **the phone:** with **From the phone** ticked, the phone app also reads Health Connect's periods (an app that tracks
  the cycle must write them there) into `YYYY-MM Period (phone).md`, a line a day like
  `- 2026-12-03 · period 1 · flow 2`. It needs one more Health Connect access (menstruation): open the app and allow it
  in Settings, as for a new habit's data; until then the rest still syncs, and the result says the period wasn't read.
  **Samsung Health doesn't share the period** with Health Connect: write its days with **+ Period** on the health page, or
  in the daily notes. Each sync reads the last 7 days, so write older ones that way too.

A day counts if either has it. A period is a run of those days (up to two days missing in it is still the same one);
the cycle is the days from one period's start to the next, on average over the last six (only those of 15 to 60
days). How long a period usually lasts is the average of the last six that are over. From them:

- the top of the daily note: `🩸 Period · day 2 of ~5` on its days, and on the others
  `🌙 Cycle day 12 · next period ~3 Jan, for ~5 days` (with how many days late instead, once past it);
- the health cards (the month's and the last 7 days') mark the period's days 🩸; the month's health says its periods
  and the average cycle (`🩸 Period 2–6 Dec · cycles ~28 days`), and the last 7 days the cycle's day;
- the training log's new entries get the cycle's day;
- the monthly review says the month's periods, and the cycle each one closed (`🩸 Period 2–6 Dec · cycle of 29 days`).

Nothing of it is sent anywhere, unless you choose a calendar for it: it is read from the vault and written back into it.

#### The period in the calendar

The period can be an event in a Google calendar too, both ways. With the property chosen (**Folders and notes**, **Cycle**),
go to the **Calendars** screen and, under **Period**, choose the calendar and the title of its events, like `Period` or an
emoji. Google then asks you to let NotesBook add events: **Settings → Accounts → Google → Accounts**, **Grant permission**.

- **From the calendar to NotesBook:** an event with exactly that title makes its days, up to today, days of the period in
  their daily notes; a day without a note gets one. Events that repeat are left alone, as they say what you expect.
- **From NotesBook to the calendar:** a period you write down on the PC, on the phone or in Obsidian makes an all-day event.
  Give the period another first or last day, on either side, and the other follows.
- **Taking a period out** takes it from both: with all its days out of the notes, its event is deleted (Google keeps it in
  the calendar's bin for 30 days), and deleting the event writes `false` in those days' notes. Deleting a daily note
  doesn't touch the event. Days that come from the phone's own file stay: change them in the app that has them.

It goes back about six months, at the PC's next refresh; a change to an event more than 40 days old can take an hour. Only
the title and the days go to Google, and everyone who sees that calendar sees them.

## Media

List the day's media in the daily note, by what you did: `reading` (books), `watching` (films and series), `playing`
(games and TTRPGs) and `listening` (artists, albums and podcasts). Each is a list, of links (`[[Dune]]`) or of plain text for a title without
a note: the list says what it is.

A link with no note gets one at the next refresh (it reads the last 7 days' lists): a media note from the Media
template, in its type's folder, its type from the list (`reading` a book, `playing` a game;
`watching` a film when TMDB finds the title only as a film, with its key, otherwise a series; `listening` as below),
its status in progress and `start` the first day it's listed (an album is `listened`, with that day as its `end` too: it
isn't in progress the days after). Its card is filled in the same refresh. Clicking the link first has Obsidian
make an empty note in its folder for new notes: that one is removed once the media note is made. A note with that name
with anything in it is left alone.

In `listening`, a link can be:

| You write | You get |
| --- | --- |
| `[[Miles Davis]]` | the artist's note, type `artist`. It has no status or start: you never finish an artist |
| `[[Miles Davis - Kind of Blue]]` or `[[Kind of Blue - Miles Davis]]` | that album's note, type `music`, with its artist |
| `[[Kind of Blue]]` | the album's note, when the name is an album's |
| `[[Radiolab]]` | the podcast's note, type `podcast` |

An album is shown by its title, with the artist beside or below it: in the notebook, on the phone, and in Obsidian in the
Media note's tables, on the Home note and in the links NotesBook writes in the day. The note keeps its whole name,
`Kind of Blue - Miles Davis`, and that is what Obsidian's file list shows. For this, the note needs its `creator`. If your
Media note is from before this, **Settings → Obsidian → Vault check** has a **Fix** for its tables.

A name that could be more than one of them is, in this order: a well-known artist, a well-known album, a well-known
podcast, any artist, then an album or a podcast. When it comes out wrong, change the note's `type`: it's looked up again.
When a site can't be reached, the note waits for a later refresh that day; from the next day it's an artist. A
name with a dash waits up to a week, as either side may be the artist; then it's read as artist first.

These notes go where the others of their type are, albums and artists together. When there are none yet and your other
media notes are in folders by type, NotesBook makes a **Music** and a **Podcasts** folder in the media folder (or uses the
ones you made); otherwise they go in the media folder itself. In Music, each artist has a folder, with their note and
their albums': `Music/Miles Davis/`. An album whose artist isn't known, or that may have several, is in Music itself.

An artist's note comes from the **Artist template** (`Artist.md` in the templates folder): the card, their
**discography**, room for your own words, and the **days** you listened to them. It isn't needed: without it the note is the
same, and the vault check's Fix creates it when you want to change it. For an artist's note made before, the Fix that
adds cards adds the discography too.

The discography is the studio albums [MusicBrainz](https://musicbrainz.org) lists, by year (no live albums,
compilations, EPs, singles or bootlegs). An album with a note is a link to it, with its status and rating, whatever kind of
album it is:

```markdown
> [!abstract]+ 💿 Discography · 17 albums
> - **1975** · Fleetwood Mac
> - **1977** · [[Media/Rumours|Rumours]] · *listened* · ⭐⭐⭐⭐⭐
```

It's between `%% vault-sync:start discography %%` and its end marker; delete the two to leave it out. It's looked up
again once a month, for new albums. While MusicBrainz is busy, it waits for the next refresh. Of several artists with
the name, it's the one with far more releases; when none stands out, only the albums with a note are listed.

Listening to an album is listening to its artist: a day that lists `[[Rumours]]` is one of Fleetwood Mac's days too,
with the album beside it. For that, the album's note needs its `creator`, which the lookup fills in. An album you list
also gets its artist a note, when there is none: right away for `[[Fleetwood Mac - Rumours]]`, at the next refresh for
`[[Rumours]]`, once it's looked up. When the `creator` has a comma, no note is made, as it may be several artists. The
days are between `%% vault-sync:start listened %%` and its end marker, the latest 20.

Daily notes from before have a single `media` list, still read. The vault check's ℹ️ **The day's media are in
reading, watching, playing and listening** has a Fix: each link in `media` goes to its note's type's list, and what
has no note stays in `media` (an empty one is removed, as in the daily template). It also brings the Days, This week
and This month blocks up to date, to read every list.

The vault check's **Fix** adds:

- to the Media template, a **📅 Days** block: the days the title appears, and the people linked on those days;
- to the media hub, **📅 This week** (the last 7 days), **▶️ Now**, **📋 Want**, **🗓️ This month**, **⭐ Finished this year** and
  **🗂️ By type**: every title with a type, grouped by it, the ones you're on first, then the ones you want.

**The covers in a grid:** the vault check also offers a **Media gallery** next to the hub (`Media/Media.base`), for
Obsidian's **Bases** core plugin (Obsidian 1.9 or later; no Dataview needed). Its views are like the hub's lists,
**▶️ Now**, **📋 Want**, **⭐ Finished this year** and **🗂️ All**, as cards with each title's cover, type and rating.
**🕒 Recent** has what you started or finished in the last 7 days, and each type has a view of its own. A gallery from
before these gets them from the vault check's **Fix**, after the views it has.
It's optional: its **Fix** creates it. Open it as a note, or show it in the hub by adding `![[Media.base]]` there. A
view's settings (card size, which properties show) can be changed in Obsidian, which saves them in the file.

A title's own note, made from the Media template, has a few properties with fixed values, which the hub's lists read:

| Property | Values |
| --- | --- |
| `type` | book, film, series, game (a video game), ttrpg (a tabletop roleplaying game), music (an album), podcast, artist (a musical one), other |
| `genre` | anything: poetry, horror, documentary… |
| `status` | want; reading, watching, playing, listening (**▶️ Now**); read, watched, played, listened (**⭐ Finished this year**, with an `end`); dropped |
| `rating` | 1 to 5 |
| `start`, `end` | days, as YYYY-MM-DD |

In Portuguese they're `tipo` (livro, filme, série, jogo, rpg, música, podcast, artista, outro), `genero`, `estado` (quero; a ler, a ver,
a jogar, a ouvir; lido, visto, jogado, ouvido; desisti), `avaliacao`, `inicio` and `fim`. Media notes written before,
with types like Movie or TV Show and days like 16/12/2026, show as a ⚠️ in the vault check: its Fix writes them as
above (days as day/month/year). A type word that says more, like Poetry, becomes the type (book) and the genre
(poetry). A type it doesn't know is left for you, named in an ℹ️.

**The status follows the dates.** When a refresh finds an `end` you've just written, the status becomes the type's
finished one (read, watched, played, listened), unless it's finished or dropped already. A `start` just written on a
`want` note makes it the in-progress one (reading, watching, playing, listening). Only a change counts: a status you
set by hand stays until a date changes again. For notes with dates from before, the vault check has an ℹ️ whose
Fix does the same, once you confirm.

### A title's card

A book, film, series, (video) game, music, podcast or artist note can have a **card** under its title: its cover beside its author (or
director, creators, developer), year, pages (or runtime, seasons, platforms) and genre, with a link to where they came
from, and under them what it's about.

```markdown
> [!info]+ 🎬 Film
> <img src="https://image.tmdb.org/t/p/w342/…" alt="" width="110" align="left" style="…">**Director:** Denis Villeneuve
> **Year:** 2021 · **Runtime:** 155 min
> **Genre:** science fiction, adventure
> [TMDB ↗](https://www.themoviedb.org/movie/438631)
>
> Paul Atreides, a brilliant and gifted young man…
```

- **Which notes:** the ones with the card's markers (`%% vault-sync:start card %%`). The Media template has them (the
  vault check's Fix adds them to an older template), so a new note has them. For older notes, the vault check lists
  the ones without one, under **Books, films, series, games, TTRPGs, music, podcasts and artists have a card** (an ℹ️), and its Fix adds it.
- **Looked up once,** by the note's name, a few notes each refresh:
  - books on [Open Library](https://openlibrary.org), or on [Google Books](https://books.google.com) when Open
    Library has nothing or can't be reached (some networks block it); neither needs a key. A translation
    is found by its own title, and gets the original's author and first year. Many Open Library books
    have no description: then the synopsis (and a missing cover) comes from Google Books, and failing that from the
    book's article on [Wikipedia](https://www.wikipedia.org) (its summary, when the article names the author; in the
    vault's language first, then English). Google lists editions:
    NotesBook takes the work whose editions have the note's title, with its earliest edition's year (the first
    publication Google knows of; a year you write is kept), and the rest from an edition in the vault's language
    when there is one. The title is the note's name, without the signs a file name can't have: a book called
    "One / Two" is found as "One Two";
  - films and series on [TMDB](https://www.themoviedb.org), with a free key set on the **Media apps** screen (an API key or
    a read access token);
  - games on [IGDB](https://www.igdb.com), with a free Twitch app's **Client ID** and **Client Secret**, both set on
    the **Media apps** screen. To make one: on [dev.twitch.tv](https://dev.twitch.tv/console/apps) (with two-factor sign-in
    turned on in Twitch), **Register Your Application**: any name, OAuth Redirect URL `http://localhost`, category
    Application Integration, client type Confidential; then **New Secret**;
  - albums and EPs on [MusicBrainz](https://musicbrainz.org), with the cover from the
    [Cover Art Archive](https://coverartarchive.org), or from Deezer when it isn't there; no key. A name many albums have needs the artist, in `creator`.
    The card also has the **tracks** with their lengths, from the release most like the others (not a deluxe one); more
    than 20 start folded. An album noted before gets them too, by its `link`. When MusicBrainz is busy, the next refresh
    asks again;
  - podcasts on Apple's directory, with what the podcast's own feed says of it, or on [gpodder.net](https://gpodder.net);
    no key. One with a station's name before its title is found by the title alone;
  - musical artists on [Deezer](https://www.deezer.com), with their photo, and what
    [Wikipedia](https://www.wikipedia.org) says of them (in the vault's language first, then English); no key. Of several
    with the name, the one followed far more than the others.

  A book's cover comes first from the page in the note's `link`, such as its page on StoryGraph or on its publisher's
  site: it is the edition you have. The sites above fill in the rest, and give the cover when the page has none. For the
  other types, the page is read only when those sites have no cover or synopsis. NotesBook uses a page only when the page's
  title starts with the note's name. Artists' notes are left out.

  Like the Google client secret, the keys never leave the settings file, not even in an export. A site that can't
  be reached (no internet, or blocked by the network) holds back only its own notes, which are tried again hours
  later; the **Log** screen says which.
- **Covers are checked** about once a month. When a cover's address says the picture is gone, another is looked for. If
  there is none, the note stays as it is.
- **Only empty properties are filled:** `cover`, `creator`, `year`, `pages`, `runtime`, `seasons`, `platforms`,
  `genre`, `synopsis` and `link` (in Portuguese `capa`, `autor`, `ano`, `paginas`, `duracao`, `temporadas`,
  `plataformas`, `genero`, `sinopse`, `link`). A value you wrote is never changed. The cover is an address; nothing is
  downloaded into the vault. The synopsis is cut at a sentence's end after about 600 characters; for films and series
  it's in the vault's language when TMDB has one, in English otherwise. Cards made before synopses get one at the
  next refresh, once.
- **Tabletop roleplaying games** (`ttrpg`, in Portuguese `rpg`) get their cover from their article on the English
  [Wikipedia](https://www.wikipedia.org), once; no key. Only an article with the game's name, that says it's a
  role-playing game, is taken: a game without one has no cover until you write the `cover` (an image's address)
  yourself, like the rest. The media hub, the gallery and the reviews show them like the others.
  - **Its sessions:** the notes that link to the TTRPG note and have a date, in their name (`2026-12-12 Session 4`)
    or a `date` property. A daily note whose `playing` (or older `media`) names the game counts too. Each day counts once, its own note
    before the daily one, and links in NotesBook's own sections (the agenda, the reviews) don't count.
  - **The card** shows the genre, how many sessions, the first and the last, and the latest ten.
  - **The monthly and yearly reviews** count the sessions played in the period, by game (**🎲 Sessions played**).
- **The card shows the properties as they are,** so a value you correct shows there at the next refresh.
- **No guessing:** when the name matches more than one title (two films called Dune) or none, the card says so.
  Write the year (`year: 2021`, or the name `Dune (2021)`) or who made it (`creator: Denis Villeneuve`), and it's
  looked up again; the note gets the empty `creator` and `year` properties to write them in. A name that isn't the
  title, or puts two languages' titles together, finds nothing: rename the note, or write the author.

Your profiles on media apps are set on the **Media apps** screen; each refresh lists them, grouped by type, under **My
accounts** in the media hub, so the Home note can embed them. A Home made by the vault check's Fix embeds them, and
the hub's **▶️ Now**. These blocks need the Dataview plugin.

**What's in progress in the Home, as two callouts:** put these lines where you want
them, in any Home (one you wrote included), and each refresh fills the space between each pair: the media with their
covers and since when, the projects with their last update and where you left off. Nothing else in the Home is ever
changed.

```
%% vault-sync:start media %%
%% vault-sync:end media %%

%% vault-sync:start projects %%
%% vault-sync:end projects %%
```

**Today in the Home:** a callout with the date and the week's number, links to today's note and to the inbox (with
how many notes are in it), how many events today and when the next one starts, the tasks done today and those still
to do (due today or before), and each habit: ✓ done, ○ not yet, 💤 a rest day, with its streak (🔥12, or 🔥3 wk for
a weekly goal). Events and tasks are only counted, never named. A Home made by the vault check's Fix has it; in any
other Home, put these lines where you want it:

```
%% vault-sync:start today %%
%% vault-sync:end today %%
```

When Google can't be read, the line with the events and tasks is left out until the next refresh.

Under the links, a 🗓️ line links the notes of the month that exist: the monthly notes (the training log and the
others, named without the month), then the latest weekly review. To link more notes of the month, list them in the
settings file as `homeLinks`, each a path in the vault where `YYYY-MM` is the month and a `*` in the name stands for
any text; `label` is the link's text (left out: the note's name):

```json
"homeLinks": [
  { "note": "Book Club/Newsletter/YYYY-MM - *.md", "label": "✍️ Newsletter" }
]
```

**Media and projects together in the Home:** with these lines instead of the media and projects ones, what you're
reading, watching and playing and your projects in progress are cards side by side in one ⏳ callout: each medium
with its cover, status and since when, each project with 🧶 and its last update's day.

```
%% vault-sync:start progress %%
%% vault-sync:end progress %%
```

Under the cards, your accounts on media apps (the **Media apps** screen) are on one line, each after the icon of its
site. NotesBook asks the site itself for it, once every three months, by its front page and never by your profile's
address, and keeps it in `_files/apps`, beside your media. Where a site has none, or refuses, there's the type's emoji.

**The areas in the Home:** a card for each area, four in a row, with how many notes changed in the area's folder
(subfolders included) in the last 7 days, or, when none did, 💤 and the day of its last change. List the areas in the
settings file as `homeAreas`, each the path of the area's note (its folder is the area) and the card's text (`label`,
left out: the note's name). Then put these lines where you want them:

```json
"homeAreas": [
  { "note": "Book Club/Book Club.md", "label": "📚 Book Club" },
  { "note": "Health/Health.md", "label": "💪 Health" }
]
```

```
%% vault-sync:start areas %%
%% vault-sync:end areas %%
```

**The calendar in the Home:** the five weeks around today (the two before this week, this one, and the two after),
Monday first, in a table that reads the same on the PC and on the phone, without plugins. Each day says its day and
month, with each of its marks on a line of its own. Each day gone by links to its
note and shows how much of your habits you did (○◔◑◕●, from none to all) and 🔨 when a project moved (the note's
`making`). Every day shows 📅 with how many events it has, from the calendars shown in the agenda, and ✅ with its
tasks: those done that day, for the days gone by; those to do, due that day, for today and the days to come. Events
and tasks are only counted, never named, so the Home can be shown to others.
A Home made by the vault check's Fix has it; in any other Home, put these lines where you want it:

```
%% vault-sync:start calendar %%
%% vault-sync:end calendar %%
```

When Google can't be read, the calendar stays as it was until the next refresh.

To see each day as a card, turn on **NotesBook's look** in **Settings → Obsidian**, in the notebook. Or do it by hand:
copy [notesbook-calendar.css](snippets/notesbook-calendar.css) to the vault's
`.obsidian/snippets` folder and turn it on in Obsidian (**Settings → Appearance → CSS snippets**); a click anywhere
on a day's card then opens its note. The same snippet makes each of today's habits a chip (the ones done in the accent
colour) and keeps each part of today's lines whole, and makes cards of the ⏳ in progress and the areas, as many in
a row as fit, on any screen (never a row to scroll). In daily notes it also hides the properties NotesBook keeps for
itself, and keeps the agenda's lists from overflowing on a phone. On the phone it needs the vault's sync to bring the
`.obsidian` folder over too, and the snippet turned on there.

**Each habit's streak and best in the Home:** with these lines, each refresh writes a line a habit: its days in a row
up to today (🔥) and its best, from the daily notes of the last three years, by the habit's own "done when" rule and
its rest days (a habit with a weekly goal counts weeks). When the streak now is the best, it gets a 🏆. A Home made by
the vault check's Fix has them.

```
%% vault-sync:start habits %%
%% vault-sync:end habits %%
```

```markdown
> [!success] 🔥 Streaks
> - **Read** · 🔥 12 days · best 30 days
> - **Craft** · 🔥 4 weeks · best 4 weeks 🏆
```

## Kits

A convention for games, courses and manuals that come with a PDF: see [Kits](kits.md).

## Liveplays

For the tabletop games you **watch** (on YouTube, Twitch…), one note each, with the link and your comments, whether it
has one episode or fifty. Keep it in its system's folder:

```text
RPG/Moonfall/
├── Moonfall.md                  ← the system's note
└── Liveplays/
    └── The Long Night.md        ← from the Liveplay template
```

You don't create the note: NotesBook makes it, in the system's `Liveplays` folder, when you do one of these.

- **Add it in the notebook,** in **Today**: choose **Watched an actual play** or **Listened to an actual play**, write its
  title and choose the game. On the phone too.
- **Write it in the day's `watching`,** with the system and a dash: `[[Moonfall - The Long Night]]` (either side first).
  The next refresh makes the note, from that day. For its link too, paste the video's address there instead, or after the
  name (`Moonfall - The Long Night https://youtu.be/…`): it's read as a shared one is (below), and the list then links
  the note. An address that isn't a liveplay's stays as it is.
- **Share or capture its link** (see [Quick capture](#quick-capture)). A YouTube or Twitch link is a liveplay's when the
  title or the description names one of your systems, and the video says it's a game being played: an episode number,
  "actual play", "liveplay", "one-shot", "campaign". A recap, a reaction, a review or a trailer isn't one. The link, the channel (YouTube's) and the episode are filled in, with
  the day you shared it as the day you watched it. **The next episodes go in the same note** when their title has the
  same name; a link that's there already isn't added twice.
- **A link it doesn't recognise** goes to the inbox, like any other: a video that doesn't name the system, say, or whose
  description names several. To have it as a liveplay, on any site, give the capture
  a title like the above: `Moonfall - The Long Night`.

In the notebook, they are called **Actual plays**, and are on the shelf with your films and books. A note in a `Liveplays`
folder counts as one also without `type: liveplay`.

**Your systems** are the notes named like their folder, with that name in their `system` property too:
`RPG/Moonfall/Moonfall.md` with `system: Moonfall`. Without that, NotesBook can't tell where a liveplay goes.

To change what the notes start with, the vault check offers the **Liveplay** template (an ℹ️: it's optional; without it
they're the same). It has:

- **Properties:** `system`, `channel`, `link` (the video or the playlist), `status` (want, watching, watched,
  dropped), `episode` (the last one you watched), `start`, `end` and `rating`.
- **▶ Watch**, under the title: opens the `link`, whenever there is one (it needs the Dataview plugin).
- **Where I left off**, for the episode and the minute.
- **Episodes:** a block for each, with its own link, the day you watched it and your comments. A single video has just
  one.
- **What I thought**, and **Ideas for my own games**.

To list a system's liveplays in its note, add a heading there and this Dataview block (it needs the Dataview plugin). It
finds the ones in the note's folder and the folders in it, so the same lines work in every system:

```dataview
TABLE WITHOUT ID file.link AS "Liveplay", channel AS "Channel", status AS "Status", episode AS "Episode", rating AS "Rating", elink(link, "▶") AS "Link"
WHERE type = "liveplay" AND startswith(file.folder + "/", this.file.folder + "/")
SORT start DESC
```

Watching isn't playing: a liveplay doesn't count as one of the game's sessions. Once it has a note, link it by its name in
any day's `watching`, or in `listening` when you heard it. A name with no note and no system in it becomes a film or a series in the media folder.

## Conflict copies

When a note changes on two devices before they sync, the sync keeps both: the second as a copy, like
`2026-12-01.sync-conflict-20261201-142501-ABCDEFG.md` (Syncthing) or `2026-12-01-DESKTOP-ABC123.md` (some cloud
services). It happens most when you change the day's note on the phone while the PC refreshes it.

At the next refresh NotesBook joins a daily note's copy with the note: what you wrote, filled in or ticked on either
side stays, and the values it writes itself (steps, sleep, the agenda) are written again. Then it moves the copy out of
the vault, to the conflict-copies folder in its state folder, with the note as it was before. When both sides changed
the same line, it can't tell which one you want: the copy stays where it is, and the status line names it. Today's note
isn't created while a copy of it exists without it. When the phone app and the PC each made today's note before they
synced, both started from the template, and what you wrote on each side stays.

With Syncthing, any other note's copy is joined with its note in the same way: what was changed on each side stays. To
know what each side changed, NotesBook keeps the last versions of each note in its state folder (`note-versions`), on
this PC only. A copy it can't join stays next to the note, and the status line names it. A review's copy is merged too (see
[The weekly review](#the-weekly-review)). Other notes named after the day, like `2026-12-01 Dentist.md`, aren't
copies. See [Troubleshooting](troubleshooting.md).

# Vault roles and habits

NotesBook doesn't assume a layout for your vault. Everything it finds or creates is at a path you set: its **vault
roles**, on the settings page's **Folders and notes** screen. Your **habits** are set on the **Habits** screen.

## Vault roles

![The Folders and notes screen](images/structure.png)

Paths are relative to the vault folder, with `/` between folders. These are the ones NotesBook uses for a
folder that already has notes. A notebook made by the setup has others, in its language and with emoji:

| Role | Default | What it's for |
|---|---|---|
| Daily notes folder | `Daily` | Where today's note is made. |
| Daily note file name | `YYYY-MM-DD` | As in Obsidian's Daily notes plugin (moment.js). A `/` makes subfolders: `YYYY/MM/YYYY-MM-DD`. |
| Daily note template | `Templates/Daily.md` | New daily notes are made from it. It has the agenda markers and a property for each habit. |
| Templates folder | `Templates` | As set in Obsidian's Templates plugin. Tagged tasks in it are never synced. |
| Inbox | `Inbox` | Where Obsidian puts new notes, and where calendar event notes go by default. |
| Tasks folder | `Tasks` | The synced task lists' notes. |
| Calendar event template | `Templates/Calendar event.md` | Notes for calendar events are made from it. |
| Habits note | `Habits.md` | Its properties are the habits' targets and level thresholds; it shows their heatmaps. |
| Home note | `Home.md` | The vault's start page: **Open Home** on the tray icon and in the phone app opens it. |
| Weekly review folder and template | `Reviews`, `Templates/Weekly review.md` | The week's review (empty folder: no review). |
| Monthly and yearly review templates | `Templates/Monthly review.md`, `Templates/Yearly review.md` | The review of each month and year, in the reviews folder (empty: none of that kind). |
| Stalled projects after (days) | `30` | The review lists the projects in progress whose note hasn't changed for longer. |
| Media folder, hub and template | `Media`, `Media/Media.md`, `Templates/Media.md` | Notes for films, books, series, games and what you listen to, and the hub that lists them. A musical artist's note can have its own template, `Artist.md` in the templates folder. |
| People folder | `People` | Used by the media notes, to show who you were with. |
| Linear issues folder | none | A note for each open Linear issue, and their board, go there (see [Linear](linear.md)). Empty: none are made. |
| Training log | `Health/Training/YYYY-MM Training.md`, from `Templates/Training month.md` | A monthly note of your workouts, read for habits; made each month when it has a template. With the `training` markers, it gets the month's sessions and an entry for each day the phone recorded (see [How it works](how-it-works.md#the-training-logs-month)). |
| Monthly notes | `Health/YYYY-MM Health.md`, from `Templates/Health month.md` | Other notes made at the start of each month (add or remove them). With the `health` markers, the month's health is written in them (see [How it works](how-it-works.md#the-months-health)). |
| Medication note | none | Optional: its `### YYYY-MM-DD · …` lines are the medication changes the month's health lists. |
| Cycle | off | The daily notes' property that marks a day of the period, and/or the phone's periods (From the phone): see the menstrual cycle in [How it works](how-it-works.md). |
| Phone app folder and files | `Health/Phone` | Where the phone app writes its files (see [Phone app](phone-app.md)). |

A mistake, such as a path outside the vault or a file name format without the day, is refused next to its field. A
folder or template that isn't in the vault yet is a ⚠️ that doesn't stop saving; the vault check shows it too.

NotesBook makes a folder only when it writes a note that goes in it. The others, such as an empty one for later, you make
in Obsidian or with **+ New section**. The vault check's **Fix** creates the templates and
notes it needs (the daily note and event templates, the habits note, Home, the review and media templates), showing
each one first. The monthly notes' templates come with the setup, when you choose Health
there. Otherwise they are yours to write: any note works, and `{{date:MMMM YYYY}}` fills in
the month.

**Templates** are filled as Obsidian's Templates plugin does: `{{title}}` is the new note's name, `{{date}}` its day
(for monthly notes, the 1st), `{{time}}` the current time, and `{{date:FORMAT}}` / `{{time:FORMAT}}` take a moment.js
format. Month and day names are in English.

### NotesBook.json

The service writes `NotesBook.json` at the vault root whenever the phone app's settings change: the phone folder and
file names, the data types your habits use, the Home note, the language, and what needs attention on the PC. The phone
app reads it there, so it must sync with the vault. Don't edit it: NotesBook rewrites it.

### Property names

When NotesBook makes your settings, it chooses the property names it writes in event notes (`date`, `time`,
`location`, `calendar`, `event_id`, `event_status`) from the language you chose. They stay fixed afterwards, so
existing notes keep working if you change the language later.

## Habits

Each habit is a **property of the daily note**. Its value comes from what you type in the note, from the phone app
(Health Connect), or from the training log. These are the usual ones; the setup asks which you want:

| Habit | Property | Comes from | Done when |
|---|---|---|---|
| Read | `read` | typed (a checkbox) | ticked |
| Water | `water` | typed, or the phone's hydration total (L) | at least `water_goal` (1.5) |
| Steps | `steps` | the phone's daily total | at least `steps_active` (6100); levels in `steps_level`: 1 at `steps_active`, 2 at `steps_power` (8400) |
| Exercise | `exercise` | a workout that day, from the phone | ticked |

Change them, remove them or add your own on the **Habits** screen. Each habit has:

- **Name** (shown on screens) and **property** (in the daily note).
- **Type:** checkbox, number or text.
- **Where the value comes from**, one or more:
  - **Typed in the note**;
  - **Phone (Health Connect)**: steps, exercise, sleep, hydration, weight, resting heart rate, distance, active
    calories, mindfulness minutes, heart rate variability, body fat or floors climbed, with how to sum up the day (the total, the duration, the last value, the average, or whether there was
    any). Exercise can be filtered by the workout's name or the app that recorded it;
  - **The training log**: a day with an entry in the training log.
  - **Media in the day's note**: a day with something in the note's list for a type you pick: a book in `reading`, a
    film or a series in `watching`, a game or a TTRPG in `playing`, an artist, an album or a podcast in `listening` (with a note or not); in the
    older `media` list, a link to a note of that type. With **Read** following books and typed in the note, its box is
    ticked on a day you put a book in `reading`, and a tick of your own still counts.
  - **Projects in the day's note**: a day with a project in the note's `making` list (see
    [Projects](projects.md#the-days-you-worked-on-it)): a **Craft** habit is ticked on a day you worked on the scarf.
  - **A task**: pick one of your lists' tasks, such as "Vitamins" repeating every day. Tick it in Google Tasks, in
    NotesBook or in the day's note, and the habit is ticked for that day. It is found by its title: with the task's name
    changed, pick it again here.
- **With more than one value, use:** the highest, the sum, or "any" (for checkboxes: ticked if any is).
- **Done when:** ticked, filled in, at least a target, at most a target, or equal to a target. Used by the weekly
  review ("Read 5/7") and the heatmaps.
- **A habit to avoid:** a checkbox done when **not ticked**. Tick it on a day you did the thing ("Sugar"), and the days
  without it are the ones done: the reviews and the Home's streaks count the days in a row without it, and a streak
  is never at risk (a day not ticked by the evening is already done). A day with no daily note doesn't count. Its
  heatmap still shows the ticked days, the ones you did it.
- **Goal:** every day, or a number of days a week (1 to 6). With a weekly goal, the week (Monday to Sunday) is done
  when the habit is done on that many days: the weekly review says whether it was ("Craft `··✓·✓✓·` 3/7 · goal 3 a
  week ✓ · 4 weeks in a row"), the monthly and yearly reviews count the whole weeks that met it and the longest run of
  them, and a streak at risk is about weeks (see [Settings](settings.md)).
- **Rest days:** days of the week the habit takes off (the weekend, say). On one, not done doesn't break a streak and
  doesn't count against it: the reviews show it as `-` and count the days out of the others ("Run 5/5"). Done anyway,
  it counts. A daily note with `rest: true` is a rest day for every habit (a day ill, a trip):
  **Rest day**, after the habits in **Today**, on the PC and on the phone, writes it for you. In Obsidian, add the
  property to the note when you need it.
- **Heatmap:** whether the habit has one, in the habits note and in the phone app's history. Turned off, its block comes
  out of the habits note when you save; turned on again, it goes back at the end of the note. The habit still counts in
  the reviews, the streaks and everywhere else.
- **On the Health page:** shows the habit there with its last 7 days, and in the month's health note. Numbers, and habits
  from the phone or the training log, start with it on.
- **A note with a part for each day** (optional): a note of yours to go through a day at a time, such as a course or
  thirty short readings, with a `##` heading for each part. Choose it, and the day its first part is for. **Today**, on
  the PC and in the phone app, and the top of the day's note in Obsidian then show the day's part: its title, which opens
  it, and its first quote, or its first paragraph when it has none. A part stays until you do the habit; the next day has
  the next one, so a day missed skips none. After the last part comes the first again.

  ```markdown
  ## Day 1 · Start small
  A page is enough to begin with.

  > **Today's reminder:** one page counts.

  ## Day 2 · Go outside
  ```
- **Levels** (optional): named levels, each reached at or above (or below) a threshold. The level reached is written
  as a number (0 none, 1 the first level…) to its own property, for a heatmap with one colour step per level.

**Targets and thresholds** are properties of the habits note, such as `water_goal: 2`, read on every refresh. The
number on the Habits screen is only used while the note doesn't have the property; the status line then says so.

### Who writes what

- A habit that's **only typed** is yours: NotesBook never changes it.
- A habit with an **automatic source** (the phone, the training log) is written by NotesBook, in today's note and the
  past 7 days', and only when the value changed. If it can also be typed, what you type goes in `<property>_manual`
  (for example `water_manual`), which NotesBook only reads and combines with the automatic value.
- **A value you type into an automatic property is never lost:** NotesBook moves it to `<property>_manual`,
  recalculates, and says so in the status line.
- A day without data stays empty, never 0.

NotesBook only fills properties that are already in a note. The vault check's **Fix** adds each habit's properties
to the daily note template, its targets to the habits note, and a Heatmap Tracker block for each checkbox or number
habit.

**Sleep** counts on the day you wake up: the night's sleep, not naps. A night without data (the watch was charging)
doesn't break the streak and doesn't add to it. If you know how long you slept, type the hours in the note.

When a habit uses a new phone data type, open the phone app once and allow it under **Health Connect permissions**.

# Using the notebook

For a short list of what each screen does, on the PC, on the phone and in Obsidian, see
[How to do each thing](screens.md).

NotesBook's window shows your vault as a notebook. The notes are the same files that Obsidian opens: nothing is copied
or moved. To keep Obsidian as the only place for your notes, see
[Only as a service, with Obsidian](settings.md#only-as-a-service-with-obsidian).

## The sections

On the side are **Home**, **Today** and a section for each folder at the top of your vault. **More**, at the bottom, has
**Settings**, the folders there is no room for, and the **📥 Inbox** while it is empty. NotesBook opens on **Today**, or on
**Home** when Today is turned off.

A number at the start of a folder's name sets its place, and an emoji becomes its picture: `35 🎨 Crafts` shows as 🎨
Crafts, after the folders numbered below 35.

In **Settings → Appearance** you can also change the sections themselves:

- **Another order**: drag a section by the dots on its left, or choose them and use the up and down arrow keys. **Home**
  and **Today** move too. The phone app gets the same order, but keeps Home and Today at the bottom of the screen. Your folders stay as they are, and in Obsidian they still go by their names. **Put this order
  in Obsidian too** changes the numbers in front of them, on as few folders as it can: it shows you which before it
  starts, and the links follow. **Go back to the order of the folders' names** forgets the order you chose here. The
  Archive always stays behind **More**.
- **Another colour**: click a section's colour and choose one. Each section keeps its colour when you move it, on the
  phone too. **Show these colours in Obsidian too** puts them beside the folders in Obsidian's list of files. It's a
  CSS snippet called `notesbook-sections`: if Obsidian is open, close it, and the colours are there when you open it
  again a few minutes later.
- **Another name or emoji**: choose **Change** beside the section. Its folder in your vault gets the new name too, and
  the links to its notes, NotesBook's settings and Obsidian's own follow. If Obsidian is open, close it and open it
  again afterwards. The settings of Obsidian's community plugins aren't changed: if one names the folder, change it
  there.
- **A new one**: choose **+ New section**. It makes a folder in your vault, and you choose there the page it opens on.
  An area, crafts and spirituality keep each thing in its own folder: they are listed for you to choose which to make.
  For spirituality, turn on only what you use. For a section of crafts or spirituality you already have, **Change** offers
  the folders it doesn't have yet.
- **What new notes start from**: a new note can start from one of the templates in your templates folder, from a simple
  project, from a simple recipe, or blank. Choose it for a new section, or with **Change** for one you have. The notes already there stay as
  they are. On some pages, such as people or crafts, each kind of note has its own template.
- **Templates of your own**: **Settings → Appearance → Templates** puts a new one together from pieces. Fields go at the
  top: text, a date, a number, yes or no, or a choice. The parts of the note go below: text, tasks, "Where I left off",
  the days that mention the note, or a habit's heatmap. The lists fill themselves in here, and in Obsidian with the Dataview and Heatmap Tracker plugins. The
  templates NotesBook makes its own notes from aren't in the list.
- **Remove one**: choose **Change**, then **Remove**. Its folder goes to your vault's Archive with all its notes, and
  **In the Archive**, below the sections, puts it back. A folder NotesBook writes in, like the one with your daily
  notes, can only be hidden.

You don't have to see them all: turn off the ones you don't want in **Settings → Appearance**, Home and Today included.
Nothing happens to the folder or its notes, and searching still finds them.

## The page of each section

Each section opens on a page that suits its folder: a calendar for the daily notes, a shelf of covers for books and
films, cards for people, and so on. NotesBook picks one by itself, and you can choose another in **Settings →
Appearance**. Only the page changes, never the notes. Where there are covers or cards, two small icons at the top right
show them as a list instead, and each page stays as you left it.

| Page | What it shows | Chosen by itself for |
|---|---|---|
| **List** | The notes and folders, by name | Any other folder |
| **Calendar** | The notes that have a day, by month | The daily notes |
| **Shelf** | Books, films and the like, by their covers | The media folder |
| **Projects** | Notes with a status, and where you left off | A folder called `Projects` |
| **Loose sheets** | How each note begins | A folder called `Ideas` |
| **Reference** | What short notes say, by name | A folder called `Misc` or `Reference` |
| **Tasks** | Your Google Tasks lists together | The folder with the lists' notes |
| **Crafts** | What you are making, with its photo and its row | A folder with `Projects` and `Patterns` or `Materials` in it |
| **Recipes** | Your recipes with their photos, and a view to cook from | A folder called `Recipes` or `Cooking` |
| **Linear issues** | Your [Linear issues](linear.md#in-the-notebook) by state, in groups, a list or columns | The folder with the issues' notes, and only that one |
| **Tabletop games** | Each game system, with its games | A folder with a game system in it |
| **Health** | Steps, sleep, workouts, medication, appointments | The folder with the training log or the phone's files |
| **People** | A card for each person, and birthdays | The people folder |
| **Spirituality** | What you draw, the wheel of the year, practices | A folder with two of its parts, such as `Tarot` and `Practices` |
| **Area** | What is coming in an association or a job | A folder with parts such as `Events` and `Meetings` |

The folders' names can be in English or Portuguese, with a number and an emoji before them.

On a **List**, **Loose sheets** or **Recipes** page, the notes can be found by their fields. When at least two notes have a status, a
yes or no, or stars, a list for each shows above them: choose **made**, or three stars or more, and only those stay.
**Order** puts them by name, by stars or by a date. What you choose is kept for the next time, and **Clear** takes it off.
The **Shelf** has the same for stars.

**Make this list in Obsidian**, beside them, makes a Base in the section's folder, with a view for each status, to open
there. It needs Obsidian 1.9 or later with its **Bases** core plugin on. It is made once: change it there as you like, and
your notes don't change.

## Home: everything at a glance

**Home** only reads your notes, and names none of your events or tasks. The Home note in your vault is another thing,
and stays as it is. From the top:

- **The day:** today's date is the page's title. Under it are the habits done, when the next event is and how many tasks
  are left. Click them, or **Open Today**, to go to Today.
- **The week:** a line that opens the last [week's page](#the-weeks-page). When a new one is made, it says that your week
  is ready and how much there is to clear, until the day after the week ends.
- **In progress:** the covers of what you're reading, watching, playing or listening to, then your projects.
- **Your pages on other apps:** a link for each one in **Settings → Advanced → Media apps**, such as StoryGraph or Letterboxd. It opens in
  your browser. The vault's Home note has them on one line, under the cards.
- **The month:** each day has a sign for what's in its note: ✏️ you wrote, 📖 read, 🎬 watched, 🎮 played, 🎵 listened, 🧶
  made something, 🍲 cooked or 👥 were with someone. The line below is the share of the habits done. The arrows go to other months,
  and a day opens its note.
- **Days in a row:** for each habit, how long it has been kept up and the best so far, in weeks when its goal is by the
  week.
- **On this day:** the first words you wrote on this date in other years.

Click a part's name to fold it. A note opened from Home has **← Home** to go back.

## Daily notes, media and projects

- **Calendar:** click a day to open its note. A day without one offers **Make this day's note**. **📊 All habits**, at the
  top, opens the habits note.
- **A day that has passed** opens as Today does, from the calendar, from Home or from a link: its habits, what you wrote,
  its agenda and tasks, who you were with and what you read or watched. What you change goes into that day's note. **⋯** →
  **Show everything** shows the note as it is written, and again goes back.
- **Shelf:** the first tab, **Recent**, has what you read, watched, played or listened to in the last 7 days: what is in
  those days' lists, and what you started or finished then. Each type (books, films and so on) has a tab of its own, in **Now**,
  **Want**, **Finished** and **Dropped**, by the status in each note. Click the name of a status to fold it; it stays so.
  The search is by title or by who made it: in **Recent** it looks in every title, and in another tab only in that type. The
  stars, beside it, do the same; the order is the last one. An album has its artist below the title. The
  actual plays kept with your tabletop games are here too, with the game they play. **New note** asks what the title is (a
  book, a film and so on) and puts it in **Want**, except an artist, who has no status; **Just a note** makes a plain one, listed under **Other notes**. In
  the media folder's main note, the lists NotesBook writes (now, want, this week and so on) show their titles.
- **Projects:** each card has where you left off, the last update and the next task. Change its status there, or choose
  **Add an update** to say what you did. A project that has stood still says for how many days. A new project can have a
  type, such as a course or a piece of writing, and its note starts with what that type needs. See
  [Projects](projects.md#types-of-project). **Make a board in Obsidian** puts them on a
  [kanban board](projects.md#a-board-in-obsidian) there.

## Tasks

The lists you chose in **Settings → Accounts → Google → Tasks**, together: overdue, today, next and without a date. Tick a task,
or write a new one with its list and its day: **Today**, **Tomorrow**, **Next week** (its Monday), **No date** or
**Another day**. Both go to Google at the next update. A task you tick goes to the end of its part, here and in **Today**.

Each list has a colour, the same here and in **Today**. The buttons at the top show one list alone, with how many tasks it
still has. The day is at the right of each task, in red when it has passed.

The pencil, which shows when you point at a task or reach it with the keyboard, changes its words and its day, here and in
**Today**. A task that repeats (↻) is changed in Google Tasks, and one written in another note is changed in that note. If a task's words,
or its day, changed in Google too before the update, Google's stay.

The icon of a person, beside the pencil, says who the task is with: see [People](#people).

**Old ones, still open** are from before today and are no longer in Google's lists. **Done lately** has what you ticked.

## Recipes

Each recipe is a note, with a card here: its photo, the kind of dish, how long it takes and its stars. The favourites
come first, then the ones to try. Choose **Recipes** as the page of any section, in **Settings → Appearance**.

- **From a link:** choose **New recipe** and paste the address. NotesBook reads the page and fills in the note: the name,
  the ingredients, the steps, how long it takes, how many it serves, the photo and the link. The note starts from the
  section's template, or from a simple recipe when it has none. Some sites don't say the recipe in a way that can be
  read, or don't let it be read: the note then has only the link, and you write the rest.
- **By its name:** write the name instead of a link.
- **From the phone:** share a page from its browser, or paste the link there: see [The phone app](phone-app.md).
- **To cook:** open the recipe and choose **Cook**. It shows the ingredients and the steps in large letters, and the
  screen stays on. Click a step to mark it as done.
- **To say you cooked it:** at the end of **Cook**, choose **I cooked this**, and the recipe goes to today. Or choose **Cooked**
  on the Today page, or on another day's, and write its name: a name without a recipe starts a new one. The top of a
  recipe's note has the days you cooked it.
- **For more or fewer people:** change **For how many**, and the amounts follow. This needs the number of people in the
  note (`serves`). Without it, choose half, twice and so on. Only this view changes, never the note. The amounts written
  inside the steps stay as they are.
- **The shopping:** tick what you already have, and choose the button below the list. The rest goes to the Google Tasks
  list you choose, with the amounts you see. What is already open in that list isn't added again.

In Obsidian a recipe is the same note, with its properties, its ingredients as boxes to tick and its steps. NotesBook finds
the two parts by their headings, **Ingredients** and **Steps** (or **Method**), and the photo by the `cover` property or
the first image of the note.

What you cooked is in the day's note, in the list `cooking`, as a link such as `[[Tomato soup]]`. You can write it there
too. It is apart from the projects in `making`: a dinner doesn't count as a day on a project. NotesBook adds the list to a
day the first time you say you cooked something. A new recipe made from NotesBook's simple one ends with its days, which
need the Dataview plugin in Obsidian. For the others, put this at the end of the note or of your template, with the
folder of your daily notes:

```dataview
TABLE WITHOUT ID file.link AS "Day"
FROM "Daily"
WHERE contains(cooking, this.file.link)
SORT file.day DESC
```

## Crafts

What you are making comes first, each with its photo. The parts go in folders called `Projects`, `Patterns`, `Ideas` and
`Materials`.

- **The row:** what is made in rows, such as crochet or knitting, has **−** and **+** to count them, and **Remember** for
  next time. Both are also at the top of the project's note, and are kept under its **Where I left off**.
- **A new one:** **+ Project** asks for the craft, who it is for and the pattern: one from your vault, or a web page.
- **From a pattern:** **Start a project**, beside the pattern. **Open pattern** then opens it beside what you are doing.
- **Photos:** **+ Photo** puts one in the project. The first one is its picture here.

## Tabletop games

Each system is a folder with a note of the same name, whose `system` property has that name too. To add a system, make them
in Obsidian. The one used last comes first.

- **A game:** **+ Game** asks for its name and how it is played, solo or campaign. It gets a folder with its note, and its
  card has its status, where you left off, its sessions and its characters.
- **Sessions, characters and one-shots:** the buttons beside the system make each one in its folder, already linked to
  the game.
- **The oracle:** a solo game can have one, which answers in the game master's place: a simple one made here, a note or a
  PDF. **Open the oracle** opens it beside the game or the session. To choose another, open the game's note and choose
  **⋯** → **Change oracle**.
- **Books:** the system's PDFs, the last opened first.
- **For the GM:** folders and notes with `GM` or `Secret` in their name stay closed under this heading, so that a player
  doesn't read them by accident.

## Health

- **The last 7 days:** steps and sleep, and the health habits to tick. The numbers come from the phone app.
- **Health habits:** each with its last 7 days and how many times this month. Any habit can be here: tick **On the Health
  page** in its settings ([Habits](vault-roles-and-habits.md#habits)).
- **+ Follow a task** counts a task here, such as a daily "Vitamins", without making a habit of it: no heatmap, no
  streaks and nothing new in your notes. Tick the task as usual, in Google Tasks, here or in Obsidian. The days already
  ticked in their notes count at once. **×** stops following it; the task stays. The month's health note has its count
  too. It is found by its title: after renaming the task, choose it again.
- **Cycle:** when the settings read it (**Folders and notes**, **Cycle**), the day you are on, when the next period is
  likely, how long it should last, and the last ones. **+ Period** writes the days in their daily notes, in the property
  you chose; it suggests the last day from how long yours usually last. **Change**, beside one of the last ones, gives it
  another first or last day (in Obsidian, change the property in those days' notes). With enough
  days written, it shows your sleep and your workouts' energy during the period and on the other days. Samsung Health
  doesn't share the period with other apps, so it doesn't come from there: write it here, or keep it
  [in a calendar](how-it-works.md#the-period-in-the-calendar). **Hide** takes the cycle away from
  everywhere, and keeps the days in your notes.
- **Training plan:** **+ Workout** gives a workout its days of the week and its exercises. **I did this workout** puts it
  in the training log, with the exercises to correct there. The plan is in the routines' note, so you can also write it
  in Obsidian: under **Current**, a heading like `### Monday, Thursday · Legs` and an exercise on each line. An hour after
  the days is optional (`### Monday, Thursday 18:30 · Legs`), for the plan
  [in your calendar](how-it-works.md#workouts-in-the-calendar). For a plan
  that changes every few weeks, see [A training plan in blocks](#a-training-plan-in-blocks).
- **The month:** each day with its workouts, steps and sleep. For each workout, choose the energy from 1 to 5 and write
  how it went: it goes to the training log.
- **A workout of the plan that the phone recorded:** in the month's list, choose the plan's workout in **Join to a workout
  of the plan…**. The two become one entry of the training log, with the workout's exercises, and the plan counts it as
  done. If you had already chosen **I did this workout**, what you wrote there is kept: the button is then **Join to**, with
  what the phone recorded, or the two entries become one. **Not from the plan** takes them apart. The day's whole record is
  joined, also a walk on the same day. In Obsidian, write the workout's name in the entry's heading, before what the phone
  recorded: `### 2026-12-09 · Legs · Strength training 45 min`.
- **Notes for the month:** the measurements and how you felt, when you have a monthly note with those parts.
- **Medication:** **+ Change** writes down what you started, stopped or changed, with its day.
- **Appointments:** **+ Appointment** makes its note, with the day and, if you want, the hour, how long it takes and the
  place. What you want to ask shows here until the day comes. They can also be in Google Calendar: see
  [Appointments in the calendar](how-it-works.md#appointments-in-the-calendar).

These pages show what is written and nothing more: they don't say what it means for your health. The files the phone
app writes can't be edited, so they don't open.

### A training plan in blocks

Some plans change every few weeks: the same workouts for a month, then others. Write all of it once, in the routines' note,
and the page shows only the block you are on.

1. On the **Health** page, choose **+ Workout** and save the first one. This makes the note, called `Routines`, if there is
   none yet.
2. Beside **Training plan**, choose **Open the note**.
3. Under **Current**, write the workouts of the block you are starting with.
4. Under **Next blocks**, write the others, in order:

```markdown
## Current

**Block 1 · Start**

### Monday · Legs
- Squats · 3 × 8

### Thursday · Back
- Rows · 3 × 8

## Next blocks

### Block 2 · Stronger
Weeks 5 to 8

#### Monday · Legs
[[Course.pdf#page=20|exercises]] · [video](https://example.com/legs)
- Squats · 4 × 8

#### Thursday · Back
- Rows · 4 × 8

## Before
```

- **The headings matter:** `##` for the three parts, `###` for each block under **Next blocks**, and `####` for the workouts
  in it. A block with no workouts is passed over.
- **A workout's heading** has the days, then ` · `, then its name. With no days, it is for any day.
- **Exercises** are lines that start with `-`. Any other line stays in the note, and shows on the page only when it has a
  link.
- **Links** to a page of a PDF (`[[Course.pdf#page=20|exercises]]`) or to a video go in a line under the workout's heading,
  or in an exercise. A click opens the PDF at that page, beside the notes, or the video in the browser. This works in any
  plan, with blocks or without.
- **The name in bold**, under **Current**, says which block you are on. It isn't needed.

When a block is over, choose **Start the next block** under the plan, then **Start it**. The first of the **Next blocks** goes
to **Current** with the day it started, and the old one goes to **Before**. Nothing is deleted, and nothing changes until
you choose it: a block can take as long as you need. In Obsidian, do the same by moving the text, with the workouts'
headings at `###` under **Current**.

## People

A card for each person, with the birthday, how you met and when you were last together. **+ Person** makes one, and
**Change** corrects it. The next birthdays are at the top, and each one is in **Today**'s agenda on its day, in the morning
summary and in the weekly review of the week before.

Being together comes from **Who with**, on the Today page. Open a person to see all the days, and the notes that speak of
them.

A task or an event can be with someone too. Point at it, in **Today** or on the tasks' page, and click the icon of a person
at its end: write a name and press **Enter**, or click the **×** beside one to take it out. For a task or an event that
repeats, the names are there every time; tick **Only this time** when they aren't. The names show under it, and the
person's page has what is **To do** with them, to tick there, and the **Next events**.

- An event with someone isn't a day together yet. **Who with** offers the name, after **From the events:**, and one click
  says that they were there.
- **Next events** has today's, and the next times of the ones that repeat.
- Google isn't told: the names stay in your notes. An issue in Linear is [given to someone](linear.md#giving-an-issue-to-someone-else)
  instead, and a task written in another note is changed in that note.
- In Obsidian, it's `@[[Ana]]` after the words of the task or the event.

## An association or a job

The page **Area** starts with what is coming, day by day. Then come the projects and the roles, each with its notes, and at
the end what went by and what you wrote, together: the buttons there show only the events, the meetings, the texts or the
ideas. Each part is a folder: `Events`, `Meetings`, `Projects`, `Roles`, `Writing`, `Ideas` and `Inbox`. Only the ones that
exist show. **+ New** makes an event, a meeting, a text or an idea. When there is only one of these folders, the
button has its name.

The **+** beside a role makes something for it: a note, which goes to the role's folder, or a task, written under **To do**
in the role's own note. The role then says how many are open. In Obsidian it is the same folder and the same note, and the
task is ticked there too. These tasks stay in the note: one that should be in Google is made in **Tasks**.

The events waiting in its `Inbox` show with what is coming. **File … in Events** sends them all to the events' folder, after
asking; **File in…**, beside one when you point at it, sends it to another folder. The other notes of the `Inbox` have a
list of their own. An event's note keeps following its event wherever it is, and in Obsidian you find it in its new folder.

A section can have several areas, each in a folder of its own.

## Runes, tarot and other things you draw

The page **Spirituality** has a tab for each thing you draw, such as **Runes** and **Tarot**, and then **Celebrations**
(the wheel of the year), **Practices** and **Study**. It has only the ones whose folders are in the section, so there is
nothing to turn off.

- **Its folder:** `Runes`, `Tarot`, `Oracle cards`, `Lenormand`, `Ogham` or `I Ching`, with a note for each rune or card. You
  can have more than one. Readings with several cards go in a folder inside it called `Readings`.
- **A whole tarot at once:** the button under the cards makes the ones that are missing, up to all 78, each a note with a
  short explanation, a sign and places for your own words. The major arcana have their planet or sign of the zodiac, and the
  suits ♣ (wands), ♥ (cups), ♠ (swords) and ♦ (pentacles). To see a picture instead, clear the card's `sign`. The cards you
  have stay as they are, and in Obsidian they are notes like any others.
- **What each one is** shows in a box above the note of a rune or a tarot card, so that it isn't changed by accident:
  **Change** opens it to write in. It is what the note says between its title and its first heading. In Obsidian, the
  notes made by that button have it in a box too (a callout).
- **Keeping the day's:** make a habit of the **text** type under **Settings → Habits**, called `Tarot`, for example. You
  fill it in on Today or on this page, and the page counts on how many days each one was drawn.
- **Anything else** works too, when the folder and the habit have the same name: a folder `Dice` and a habit `Dice`.
- **Order and groups:** tarot cards go by arcana and suit, by their names (`The Fool`, `Ace of Cups`), and runes in their
  usual order. For others, write `number` and `group` in the note's properties, or put each group in a folder.
- **What each one shows:** the sign in its `sign` property, or else the first picture in its note. A tarot
  card with neither shows its number.
- **Celebrations and practices:** each one says what it is, and opens its note, where you write your own. The explanation is
  the first paragraph of the note, under its title. For a new practice, there is a box to write it.
- **The eight of the wheel of the year** (Samhain, Yule, Imbolc, Ostara, Beltane, Litha, Lughnasadh and Mabon) have an
  explanation even when their note has none. The button under them writes these explanations in the notes, to change them
  and to see them in Obsidian. Nothing you wrote changes.

## Short notes to look up

The page **Reference** shows what each short note says, so there is no need to open it: a size, a recipe, a phone
number. **+ Note** writes one here. With many notes, a box at the top searches only these. An encrypted note shows a lock,
and opens in Obsidian.

## The Today page

Today has the habits, the text of the day's note, the day's events and tasks, and a field for the Inbox. What you tick or
write here goes to the day's note, and ticked tasks go to Google at the next update.

- **Habits:** click one to tick it, or to write its number. What you draw or write each day has a field of its own,
  side by side where there is room.
  A habit with [a note of its own](vault-roles-and-habits.md#habits) has the day's part of it on a card: click its title
  to read it whole. **Rest day**, after the habits, is for a day ill or a trip: a habit not done on it doesn't break its streak. Click it again to take
  it back.
- **The day's text:** your notes on the day, saved as you write.
- **Agenda and Tasks:** click the title to fold a part, and again to open it. Folded, it says how many events are still on
  or to come, or how many tasks are left to do. What you watched, read and played folds too. NotesBook keeps them as you
  left them.
- **Who with:** the people you were with. A name without a note can get one there, or stay as only a name. The people in
  the day's events are offered beside them.
- **Watched, read, played, listened, made, cooked:** choose what it was and write the title. A new title gets its own note, and its
  cover comes at the next update. Tick **Finished** to give it stars; a film has it ticked already, and an
  album has its stars at once. For an actual play, say if you
  watched it or listened to it and which game it is: its note goes with that game. The two small buttons show the titles as cards or as
  a list. **Cooked** is there when you have a [recipes](#recipes) section.
- **Inbox:** for what comes to mind. Write it now, and file it later: the link beside it says how many notes wait, and
  opens the Inbox.

To write something down without opening the notebook, right-click its icon, next to the clock, and choose **New note in the
inbox**.

## The Inbox

**📥 Inbox**, at the bottom of the sections, or in **More** when nothing waits, has everything that waits for its place, with the count beside its name: what
you wrote down, and what is in the `Inbox` folder of each association or job, under its name. Each note has two buttons:

- **File** sends it to a section, or to one of the area's folders when it came from there.
- **Delete** sends it to your vault's trash, and **Undo** brings it back for a moment. If other notes link to it,
  NotesBook asks first.

Nothing leaves the Inbox by itself. The notes stay in their own folders until you file them, so Obsidian shows them where
they always were.

## The week's page

Once a week, NotesBook makes a note with a summary of it: [the weekly review](how-it-works.md#the-weekly-review). The
notebook shows it as a page, opened from Home:

- **The days**, with the first words you wrote in each. Click one to open it.
- **Finished in Linear:** your [Linear](linear.md) issues completed in the week, when there are some.
- **To clear:** how many notes wait in the Inbox, with **File** to go there, and the overdue tasks, to tick here. The last
  review shows what is still to clear now; an older one, what there was then.
- **Stalled projects:** write what you did, or choose **Pause** or **Finish**. The project's note changes at once.
- **The habits**, **what you read, watched and made**, and **next week's** events.
- **My notes:** yours to write in, under the summary.

The arrows at the top go to the weeks beside it. **⋯** → **Show everything** shows the note as it is written, and
**What the review has** opens its settings.

In **Settings → Weekly review** you choose the day and the hour it is made, what goes in it, or to have none. The choice
is for the note itself, so the phone and Obsidian show the same.

In Obsidian the review is a note in your reviews folder, with the same parts. Its boxes and its **Update** field do what
the buttons do here, at the next refresh.

## Heatmaps

The habits note has a heatmap for each habit: a square for each day of the year, stronger when you did more. Point at a
square to see its day, click it to open that day's note, and use the arrows for other years. It opens from **📊 All
habits**, beside the habits on Today.

## Writing in a note

Click in the text and write. Titles, lists and links look the way they will read, and the signs that make them show
when the cursor is there. What you write is saved a moment after you stop, and the top of the note says **Saved**.

- **Ctrl+B** makes bold and **Ctrl+I** italics. **Ctrl+Enter** ticks a task.
- **+ Time**, in **⋯** and above the day's text, or **Ctrl+;**, writes the time where the cursor is, with the date as
  well when the note isn't a day's. It follows the formats of Obsidian's Templates, when you set them.
- **Fields:** what a note has at its very top, such as a status, a date or a rating, shows below its name in boxes to fill
  in, with stars to click. Click the last star given to take them all away. In a craft project, **All fields** shows
  what its card says already.
- **+ Field**, beside them and in **⋯**, adds one the note hasn't: those its kind of note has, such as the end date of a
  book, stars, or one of your own with its name and kind. In Obsidian they are the note's properties, to see and change
  there with nothing to set up.
- **Contents**, at the top, goes to a part of a long note.
- **⋯**, beside it, has what is used less: the properties, adding an image, a PDF or a file, and opening the note in
  Obsidian.
  **Show everything** shows the note's text as it is in the file.

The keys, while you write: **Alt+Enter** opens the link where the cursor is, **Tab** and **Shift+Tab** move a line of a list in
and out, and in a table **Tab** goes to the next cell and **Enter** to the one below.

At the end of a note, except in Today, are the ones it links to, and then the **notes that link here**, each with the words
around the link: a scarf's note shows in the wool's. Only the links you write count, or put in a property, and not those in the
parts NotesBook keeps filled in. A person's note has **In these notes** instead. In Obsidian, **Backlinks** shows the same, with
nothing to set up: it is a core plugin.

If the note was renamed or deleted somewhere else while you
wrote, **Put it back** makes it again with your text, and **Let it go** leaves it.

## Pictures, PDFs and files

- **A picture:** paste it, drag it into the text, or choose **⋯** → **+ Image**.
- **A PDF:** choose **⋯** → **+ PDF**, and one from your vault or from this PC. It opens beside the note, so you can read and
  write at the same time. The four small icons above it put it to the left or right of the note, above it or below it, and the
  notebook keeps your choice. Drag the line between the two to give one more room. Write the page you are on in **On page**, and **Open book** goes back to it.
  The book can also take the full page, and **Keep beside the notes** brings it back.

- **Any other file:** drag it into the text, or choose **⋯** → **+ File**: a document, a spreadsheet, a recording. Its
  link opens it in the program your PC has for it. A program, or a kind of file NotesBook doesn't know, is only shown in
  its folder.

NotesBook keeps a copy in your vault, in a `_files` folder beside the note, so Obsidian has it too. A picture can have
up to 50 MB, and any other file up to 300 MB. If your vault goes to your phone, so do the files in it.

## Another name or place for a note, or deleting it

Open the note and choose **⋯**:

- **Rename:** the links to the note get the new name too, in all your notes.
- **Move to…:** another section, or a folder in it. The links keep working.
- **Archive:** the note goes to the Archive in your vault. Nothing is deleted. To have it back, open it there and choose
  **⋯** → **Put back**.
- **Delete:** the note goes to your vault's trash, the `.trash` folder, and **Undo** brings it back for a moment. If other
  notes link to it, it says how many: those links stay, and lead nowhere. Its photos and files stay where they are.

To get a note back later, see [The trash](#the-trash).

If there is already a note with that name there, nothing is changed, and it says so. Some notes keep their name and place,
because NotesBook finds them by it: the daily notes, the templates, the reviews, a tabletop game's own note and the like.

## The trash

**Trash**, behind **More**, has the deleted notes, the last ones first, with where each one was. It is in
**Settings → Advanced → Trash** too, also for when you write your notes in Obsidian.

- **Read** shows what the note says, before you decide.
- **Put back** takes it to where it was, and makes the folder again if it's gone. If there is a new note with its name by now,
  the one that comes back gets a number: nothing is written over. The links to it work again.
- **Put back in…** asks for a section or a folder: NotesBook doesn't know where the note was, because it was deleted in
  Obsidian, for example, or before NotesBook kept that.

The notes you delete in Obsidian are there too, when **Deleted files** in its settings is the vault's trash (the `.trash`
folder). Obsidian itself doesn't show that folder. Pictures and other files deleted in Obsidian aren't listed: take them out of
`.trash` in File Explorer.

NotesBook never empties the trash. To delete a note for good, delete it from `.trash` in File Explorer. The two small files
there, `notesbook-from-pc.txt` and `notesbook-from-phone.txt`, say where each note was.

## Searching

The box at the top looks in the names and the text of your notes, but not in your templates or the files the
phone app writes, and shows up to 60. Accents and capitals don't matter, and with
several words it finds the notes that have all of them.

**Settings** has a box of its own, which looks in the settings and in the help.

## The notebook and Obsidian

You can have both open. What you change in one shows in the other within moments. If the same part of a note was changed in
both, the notebook shows you the two texts and asks which to keep.

To do your day there, see [Using NotesBook in Obsidian](obsidian.md).

Whatever your plugins do is only done in Obsidian. Encrypted notes and the files the phone app writes don't open in the
notebook.

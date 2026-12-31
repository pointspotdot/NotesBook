# Phone app

**NotesBook** for Android does two things. It opens your notebook at **Today**, from the vault on the phone. And it reads
the Health Connect data your habits use (steps, workouts, sleep, water…) and writes it into that vault, in files of its
own, which the service on the PC reads to fill in your habits. The app is optional: without it, your habits are what you
type in the daily note.

For the everyday things, and why the app asks for each permission, see [Using NotesBook on your
phone](using-the-phone.md). The app has the same guide inside, without internet: **More → Help**.

## Today on the phone

**Today** is the day's note in the vault on your phone, the same one Obsidian opens there. What you write in Obsidian
shows in the app, and what you do in the app is in Obsidian at once, with the PC off too. The page looks at the note again
every few seconds; the round arrow at the top right does it at once. It shows what has reached the phone: the PC still
refreshes the agenda at its own pace.

- **Habits:** the ones with an empty circle are yours to do: tap one to tick it; one with a number or a word asks for it.
  The ones only the PC fills in, such as steps, are grey and without an outline. **History ›**, beside the title, shows
  a square for each day, back to your first notes (three years at most); tap a square to open its day. One that follows your media or your crafts, such as reading, is ticked as soon as you add a book to the
  day, and stays so while the book is there. For a word, the names that fit, with their signs, come as you write. When the word is a note of yours, like the rune you drew, a card below shows its sign or picture, its name
  and what the note says of it: tap the card to read the note, or the habit to change it.
  A habit with [a note of its own](vault-roles-and-habits.md#habits) has the day's part of it on a card: tap it to read it whole.
  **Rest day**, after the habits, is for a day ill or a trip: a habit not done on it doesn't break its streak.
- **Notes:** what you wrote about the day, as you wrote it, set apart in a book's letters. The pencil at the top opens it to write, with the same buttons as any note; the habits and the
  agenda stay out of the way.
- **Agenda and tasks:** as the PC last wrote them in the note. Tick a task and its box is ticked in the note: Google has
  it once the vault has synced and the PC has refreshed. The arrow beside **Agenda** and **Tasks** shows they
  fold: tap the title to close that part, and again to
  open it: closed, it says how many events are still on or to come, or how many tasks are left to do, and the app keeps it that way.
- **Read, watched, played, listened, made, cooked:** what the day has, as cards or, with the two small icons, as a list. Tap one to read its note; going back returns to the day, where you were. A title with a cover
  shows it, once the PC has sent it to the phone. **Add**, after them, puts in one more, as on the
  PC: choose what you did (watched a film, listened to a podcast, worked on a project…), then tap one of your titles or
  write a new one, and say if you finished it and how many stars it gets. This part folds too, and closed says how many there are.
- **With:** the people the day has. Tap one to read their note. The **×** next to a name takes that person out of the day.
  Under **From the events:** are the people the day's events are with: a tap says that they were there.
- **Inbox:** at the end, a line says how many notes wait there, and opens [the Inbox](#the-inbox-and-the-weeks-page).
- **Open in Obsidian**, the square with an arrow at the top right, opens the day's note there.
- **+**, at the top right, adds a quick note for the inbox, a task (in one of your synced lists, with a day if you want), something you read, watched, played,
  heard or made, or someone you were with. A title with no note yet gets one, and its cover at the PC's next refresh.

The app changes only the line you touch, and leaves the rest of the note as it is. Before each change it keeps a copy of
the note in its own storage, the last ones for a month.

Today's note is made by whichever you open first, the PC or the phone, from the same template. When both make it before
they sync, the PC joins the two at its next refresh, with what you wrote on each side. With Git the app asks before it
makes the note, because Git doesn't join two new notes by itself.

The notebook speaks its language on the PC. The gear at the top right opens the app's settings, with the health data's
sync.

## Home: everything at a glance

**Home** is the first tab at the bottom, the same as on the PC. It only reads your notes: the vault's own
Home note stays as it is, and **Open in Obsidian** opens it. From the top:

- **The day:** today's date is the page's title. Under it are the habits done, when the next event is and how many tasks
  are left. Tap them, or the arrow beside them, to go to Today.
- **The week:** a line that opens the last [week's page](#the-inbox-and-the-weeks-page). When a new one is made, it says
  that your week is ready and how much there is to clear.
- **In progress:** the covers of what you're reading, watching, playing or listening to, then your projects.
- **Your pages on other apps:** a link for each one set on the PC, in **Settings → Advanced → Media apps**. It
  opens in that app, if the phone has it and it takes the address, or in the browser.
- **The month:** each day has a sign for what's in its note: ✏️ you wrote, 📖 read, 🎬 watched, 🎮 played, 🎵 listened, 🧶
  made something, 🍲 cooked or 👥 were with someone. The line below is the share of the habits done. The arrows go to other months,
  and a day opens its note.
- **Days in a row:** for each habit, how long it has been kept up and the best so far, in weeks when its goal is by the
  week. They need the PC to have refreshed once with this version, to know your rest days.
- **On this day:** the first words you wrote on this date in other years.

## The Inbox and the week's page

**📥 Inbox** is in **More**, below the sections. It has everything that waits for its place, as on the PC: what you wrote down, and
the inbox of each association or job. **File** sends a note to a section, and to a folder of it when there are some; a name
taken there gets a number. **Delete** sends it to the vault's trash, and **Undo** brings it back for a moment. The app does
both at once, without waiting for the PC.

The **week's page** is [the weekly review](how-it-works.md#the-weekly-review) the PC makes: the days, the Linear issues you
finished, what is to clear, the stalled projects, the habits, what you read, watched and made, next week, and your own notes. The arrows go to the weeks
beside it, and **⋯** → **Show everything** shows the note as it is written.

**+ Update**, **Pause** and **Finish**, on a stalled project, are kept in the review, and the PC changes the project once
the vault has synced. They are there for the last two weeks; an older review only shows what it says.

What the review has, and when it is made, is chosen on the PC, in **Settings → Weekly review**.

## The sections on the phone

At the bottom are the tabs: **Home**, **Today**, the last section you opened, and **More**, which lists them all, the same as
on the PC, in the same order and colours, and without the ones you turned off. A section lists its notes by folder, the last changed
first; **Show all** opens a long folder. Tap a note to read it; the square
with an arrow, at the top, opens it in Obsidian.

- **Cards or a list:** the two small icons beside the title show covers and cards as such, or as a list, which fits more.
  Each section stays as you left it.
- **Actual plays** are on the shelf with your films and books, with the game they play. To add one to a day, choose
  **Watched an actual play** or **Listened to an actual play**, and the game. They show once you have a section with
  tabletop games: see **Liveplays** in [How it works](how-it-works.md).
- **Search:** **Search your notes**, at the top of **More**, looks in the names and the text of all your notes, also
  in the sections you turned off and in the inbox. The magnifying glass at the top of **Home** and of each section does
  the same. It works like the PC's: accents and capitals don't matter, and with several words it finds the notes that
  have all of them. The ones with the words in their name come first. The first search takes longer, while the app reads
  the notes.
- **Links** in a note, underlined, open with a tap: another note, a file, or a page in the phone's browser. The arrow at
  the top, or going back on the phone, returns to where you were in the first note. Your notes in **Today** have them too.
  At the end of a note, **Linked to** lists the notes it links to. A link to a note that isn't on the phone says so.
- **How it reads:** bold, italics, highlights, crossed-out words and code look as they do on the PC. A
  table shows in columns; when it doesn't fit the screen, slide it sideways. While you write, it shows as text.
- **Contents**, the button with the lines at the top, takes you to a part of the note, also while you write. It shows when
  the note has more than one heading.
- **The pencil**, at the top, opens the note to write in it, with its looks in sight, as on the PC: headings are large, bold is
  bold, and a list has its bullets and its boxes. The signs behind them, like `##` and `**`, show only where the cursor
  is, and the note keeps them as always. The buttons under the paper make a **heading** (again for a smaller one, and
  again for none), **bold**, **italics**, a **list** or a **list with boxes**: from what is selected, or from the word or
  the line where the cursor is. In a list, Enter begins the next item, and Enter in an empty one ends it. Two quick taps on the page open it too. The clock writes the time where the
  cursor is, with the date as well when the note isn't a day's. **✓** saves it, and **✕** leaves it, asking first when there is something to
  save.
- **Fields:** what a note has at its very top, such as a status, a date, a rating or an author, shows below its name, and
  a tap fills it in or changes it: a list for a status, stars to tap, a calendar for a day, or your own words. Tap the
  last star given to take them all away. Only that line of the note changes. A field with a link opens it, and the pencil
  beside it changes it. In a project, **Fields** shows what its card says already. **+ Field**, beside them and in **⋯**, adds one the note
  hasn't: one its kind of note has, stars, or one of your own. In Obsidian it is one of the note's properties.
- **Finding notes by a field:** above the notes of a plain list or of loose sheets, a button for each status, yes or no,
  or stars leaves only the ones you choose, and **↕** changes the order. The shelf has it for stars. The app keeps what
  you chose, apart from the PC.
- **Boxes:** tap one to tick it, without opening the note to write.
- **+** makes a new note in the section. Where the PC's page makes several kinds, the app asks which: a project, a
  pattern or an idea in crafts, a session or a character in each game, a film or a book in media, and so on. The note
  goes to its own folder and starts from the same template as on the PC, with its day, when it has one, before its name.
  **Another note** makes one in the folder you choose, from the section's template, if you set one on the PC. When the
  name is taken, the new note gets a number, or the app says so: it's never written over another.

**The shelf**, in the media section, has your books, films and other titles by their covers, on the same shelves as on
the PC: **Now**, **Want**, **Finished**, **Dropped** and, without a status, **On the shelf**. As on the
PC, the tab **Recent** has what you used in the last 7 days, and each kind has its own; they scroll sideways when they don't
fit. The search looks in every title from **Recent**, and in one kind from its tab. Tap a shelf's name to fold it; the finished and the dropped start folded. Tap a cover to read its
note, and tap its status, its stars or its days there to change them. An album has its artist below the title.

The app has no internet access, so the PC gets the covers: at each refresh it puts a small copy of the new ones in
`covers`, in the phone app's folder in the vault, and they come with the vault's sync. Until then, and for a title
without a cover, the app draws one with its name. A copy that no note uses is deleted after a month.

**The people's cards**, in the people section, start with the next birthdays. Each card has what the person's note says:
the birthday, how you met, the last day you were together and what to remember, with a photo when the note has one from
the vault. The pencil on the card fills in or changes the birthday and how you met; an open note has it in **⋯**. Tap the
card to read the note. Under it are your **Days together**, the last ones with **Show all** for the rest, and **In these notes** has the other
notes that link to that person's. What is **To do** with them comes first, to tick there, and then the **Next events**.

**The crafts' section** starts with what you're making: each project's photo, what its note says about it, and the row
you're on. **+** and **−** change the row in the note's **Where I left off**, and a tap on the number writes another;
below it is what to remember. The button with the status pauses or finishes a project, **+ Update** adds what you did
today to its **Updates**, and **Open pattern** opens the web page, the note or the PDF it follows. The same is at the
top of the project's own note. Further down are what's waiting, what's finished, your patterns and the other notes.
**+ Project**, beside a pattern, starts a project from it: say its name, the craft and who it's for. Its note is the same
the PC makes, already linked to the pattern, so **Open pattern** is there from the start.

**+ Photo**, on a project's card and at the top of its note, takes a photo with the phone's camera or lets you choose
one you have. A smaller copy goes into the `_files` folder next to the note, without the place it was taken at, and its
link to the end of the note's **Photos**. The first photo of a project without a cover becomes its picture, here and in
**Today**, and its note shows them all, below its card. The app doesn't ask for access to the camera or to your photos:
the phone's own apps give it only that one.

**The recipes' section** has a card for each recipe, as on the PC: the favourites first, then the ones to try. At the top
of a recipe's note, **Cook** opens it to cook from: large letters, the amounts for as many people as you say, and steps
to tap when they're done. The screen stays on. Tick what you already have, and the button below the ingredients adds the
rest to the tasks list you choose; the PC sends it to Google. The note itself doesn't change. **I cooked this**, at the end, adds the recipe to today, and
its note lists the days you cooked it.
**＋** makes a new one, from its name or from a link. A link is read by the PC, as the app has no internet access: the
recipe shows here once the PC is on and the vault has synced, and until then the page says it's on its way. You can also
share a page from the phone's browser to **NotesBook inbox** and choose **Save to** and the section's name. If the PC
can't read the site, the note has only the link. See [Recipes](notebook.md#recipes).

**Photos and files in any note** you can write in: **⋯** has **+ Photo** and **+ File**, which go to the note's end.
While you write, also in the day's notes, the paper clip at the top puts them where the cursor is. A photo is kept
smaller, as above; any other file is copied as it is, into the same `_files` folder. When you read a note, its pictures
show in the text, and a tap opens them; a file opens in the phone's app for it. If one isn't on the phone, because the
vault's sync leaves it out, the note says so.

**The projects' section** has a card for each project in progress: where you left off, the last update, how many of its
tasks are done and, when it has stood still for too long, for how many days. The next task is there to tick, and the one
after it takes its place. **+ Update** writes what you did in the note's **Updates**, with today's date, and the button
with the status pauses or finishes the project. The same card is at the top of the project's own note. Below are the
projects waiting, the finished ones, and the notes without a status. **+** asks for the new project's type, among the ones
you have. See [Projects](projects.md#types-of-project).

**The games' section** starts with what is coming up: the sessions and one-shots with a day ahead. Below are your
systems, the last used first: that one is open, and a tap on a name opens or closes the others. Each game has a card
with where you left off, the last update and the last session, and buttons for its status, for a new session or
character, and for its oracle, when its note names one. A solo game without any has **+ Oracle**, to choose it.
**+ Session** and **+ Character** make the note in the game's
own folder, from your template and linked to the game, and open it to write. Tap the game's name to read its note.

**+ Game**, at the top of a system, makes a new one: its folder, its note from your Kit template, and the folders for
its sessions and characters. Say whether it's solo or a campaign and, for a solo one, what answers in the game master's
place: a simple oracle that NotesBook writes for you, a note or a PDF you have, or none. **+ One-shot** makes the note
of a game of one day, with its date, and **+ Character** one that is of the system and of no game. A system that is a
single game has no **+ Game**.

Under the cards are the system's books, which open in the phone's PDF app, its one-shots, characters and other notes.
What is the game master's (with `GM` or `Secret` in its name or its folder's) is kept apart, folded, and asks before it
opens. A book opened on the PC counts there as using the system, which the phone doesn't know: the order can differ a
little. Reading a PDF beside a note is done on the PC.

To give a game another oracle, open its note and choose **⋯** → **Change oracle**. A one-shot you've played that is
still outside its system waits under **Played, to file in a system**: **File in…**, there or in the note itself, puts it
in the system you choose. See [The notebook](notebook.md).

**The health section** starts with today's health habits, to fill in as in **Today**. Then come the last 7 days, with
the steps and the sleep as bars and a dot on the days with a workout. Tap a day to see its numbers. A day with nothing
recorded is left empty. Below is the month, with the arrows for the ones before: how many workouts, how long they took,
and a calendar with each day's steps, sleep and a dot for each workout. Tap a day to see it in full and to open its
note. Then comes each workout with its **Energy**, from 1 to 5, and **How it went**. Both go to the training log, the same as on the PC;
a month without a log only shows the workouts. The page shows what is written and doesn't say what it means for your
health.

Between the last 7 days and the month are three parts that work as on the PC:

- **Health habits** shows the last 7 days of each habit you tick, and how many this month. A habit that follows a task
  counts here, and in **Today**, when the task is ticked in the day's note. The tasks you follow on the PC's health page
  show here too, without being habits; choose them there.
- **Cycle** shows the day you are on, when the next period is likely, how long it should last and the last ones, when the
  settings on the PC read the cycle. **+ Period** writes the days in their daily notes, or takes them out; it suggests the
  last day from how long yours usually last. Use it when the app that has your period doesn't write it to Health Connect,
  as Samsung Health doesn't. **Change**, beside one of the last ones, gives it another first or last day. Days that came
  from Health Connect can't be taken out here: change them in the app that has them.
- **Training plan** has your workouts by day of the week, from what the routines' note has under **Current**, with their
  hour if you gave them one. Tap one to see its exercises and its
  [links](notebook.md#a-training-plan-in-blocks): a video opens in its app or the browser, and a PDF in the phone's PDF app, on
  its first page. **I did this workout** puts it in the training log. **+
  Workout**, **Change** and **Take out** write in the note, which you can also edit in Obsidian. The hour is optional,
  like 18:30 or 18:30–19:30; empty its box to take it out. For a plan [in
  blocks](notebook.md#a-training-plan-in-blocks), **Start the next block** moves to the next one, after asking, and
  keeps the old one in the note. To say that a workout this app recorded was one of the plan, tap **Join to a workout of
  the plan…** in the month's list, [as on the PC](notebook.md#health).

**Goals** shows the table of the goals' note, when the section has one.

Further down is what you write yourself. **Notes for the month** has the measurements and how you felt, when the month's
note has those parts: tap a box to write in it. **Medication** shows what the note has under **Current**, and **+
Change** writes down what you started, stopped or changed, with its day. **Appointments** has the ones to come, with
what you want to ask, and **+ Appointment** makes the note of a new one, with its hour, how long it takes and the place if you
want; the past ones are folded below. With a calendar chosen on the PC, **Add to the calendar** says whether it goes
there: the PC adds it, once the note gets to it. If something
couldn't be saved, it stays in its box, to try again.

**The spirituality section** has the same tabs as on the PC, one for each kind of thing you draw. In it, first comes the
one of the day, to fill in as in **Today**, then the ones of the last days, and then all of them in their order, each
with the number of days it came up. In a large deck, such as a whole tarot, each suit opens with a tap. The note of a
rune or a card lists the days it was drawn. **+ Rune** or **+ Card** makes the note of one that's missing. The other tabs are:

- your **celebrations**, the next one first, each with what is celebrated; **+ Celebration** writes in its note what you did, by year;
- your **practices**, each with what it is, and **+ Practice**, which writes down the phase of the moon of its day;
- your **study**: tap the box to change what you're studying, or make a note with **+ Study note**.

The app only counts and puts in order: it doesn't say what a rune or a card means. See [The notebook](notebook.md).

**The section of an association or a job** starts with what is coming, from any of its folders: each event once, by day,
with the hour and the place. The first three days show, and **Show more** opens the rest. When some of those notes wait in the
inbox, **File 3 in Events** sends them all to that folder: it shows which ones first, and moves them in the vault, so
Obsidian has them there too. The inbox comes next with the notes that aren't events to come, and **File in…** sends each to
another folder.

**+ New** at the top makes an event, a meeting, a text or an idea, beside the main notes and the tasks still to do: a tap on
these opens **Tasks** on that list. Below are a card for each project and a line for each role, with their notes in sight.
The **+** of a role makes a note in its folder, or a task under **To do** in its own note.
Last, what happened and what you wrote are one list, with a button for each kind and the first thing each note says. With more
than one area in the section, each opens and closes under its name.

**Loose sheets** and **Reference** show what each note says, without opening it. On the loose sheets, the last ones changed
come first in each folder. On Reference, they go by name, and with many notes a box at the top searches only these. An
encrypted note there shows a lock, and opens in Obsidian: the app never reads it.

**The calendar**, in the daily notes' section, shows a month at a time, with the arrows for the others. A filled day has a
note: tap it to read it. The dot says you wrote something in it, or that there are other notes of that day. A day without
a note offers **Make this day's note**, from the same template as on the PC. Below are the
first words of each day you wrote in, and then the notes of no day. The events of other days are in Google Calendar: the
app shows the ones in each day's note.

**The task lists' section** puts all your lists together, by when each task is due: overdue, today, next and with no
date. Each list has its colour, the same as on the PC. The buttons at the top show only one list, and say how many tasks
each still has. The day is at the right, in red when it has passed, and **↻** marks a task that repeats.

Tap the circle to tick a task: it goes to the end of its part, crossed out. When you open the page again, one of another day is with the ones done lately. **+** adds one, to the list
you're looking at. It starts with today chosen, and then with the choice you last made. The old ones and the ones done
lately are folded at the end. Google has what you did once the vault has synced and the PC has refreshed.

Tap a task's words, here and in **Today**, to change them or its day: **Today**, **Tomorrow**, **Next week** (its Monday),
**No date**, or **Another day…** from the calendar. A task that repeats is changed in Google Tasks: here a tap only says who it is **With**. One you ticked isn't changed
either, and one written in
another note is changed in that note. If a task's words, or its day, changed in Google too before the PC refreshed, Google's stay.

**Delete**, in the same window, asks first and takes the task out of its list. Google deletes it once the vault has synced
and the PC has refreshed. One written in another note can be deleted here too. A task that repeats is deleted in Google
Tasks, and one with subtasks as well: the PC says so and puts it back. Untick one that is done to delete it.

**With**, below the day, says who the task is with: write a name and tap **Done** on the keyboard, or tap one that is
offered. A tap on a name there takes it out. An event in **Today** opens the same with a tap. For what repeats, the names
are there every time, unless you tick **Only this time**. Google isn't told.

With [Linear](linear.md), **+** also makes an issue, and the section with the issues' notes shows them by state, to change
their state, priority, date and person.

**Nothing you write is lost.** When the note changed somewhere else while you were writing, on the PC or in Obsidian,
the app joins the two; when both changed the same place, it shows both and asks which one stays. What you're writing is
kept in the app every few moments: if the app closes, it opens there again.

Some notes are written by NotesBook, and the app says so instead of showing the pencil: the task lists, whose boxes you can still tick, and the phone app's own files. In a note
with a part that NotesBook writes, between lines like `%% vault-sync:start card %%`, that part stays as it was.

**Another name or place for a note.** **⋯**, at the top of an open note, has **Rename**, **Move to…** another section or
a folder in it, and **Archive**. In the Archive, **Put back** takes a note you archived back to where it was. It's the PC
that does it, so the links to the note follow. Until then:

- the note says it's **waiting for the PC**, and you can cancel the change there;
- you can read it, but not write in it on the phone;
- with the PC off, it waits. The change comes once the PC is on, has refreshed, and your vault has synced.

When the PC can't do it, because the name is taken for example, the note stays as it was and says why. Nothing is
deleted or written over. A day's note, and the notes NotesBook finds by their names, such as your habits note and your
templates, don't have these in **⋯**. Neither does any note while NotesBook on the PC is an older version.

**A day's note** opens as the day does in **Today**, to tick its habits and fill in what's missing; the pencil writes in
its notes. A task of a day more than two weeks back is ticked in its list: the PC no longer reads that day's.

**Notes that link here** are at the end of a note, after the ones it links to, each with the words around its link. The list
takes a moment to show the first time, because the app reads every note for it.

**Deleting a note.** **Delete**, in the same **⋯**, takes it to the vault's trash, the `.trash` folder, at once and with the
PC off too. **Undo** brings it back for a moment. If other notes link to it, the app says how many: those links stay, and
lead nowhere.

**Getting one back later.** **More** → **Trash** has the deleted notes, the PC's too: **Read** one, and **Put back** takes it to
where it was, also with the PC off. When nobody knows where it was, **Put back in…** asks. Nothing empties the trash: see
[The trash](notebook.md#the-trash).

A note that looks like a game master's asks before it opens. The sections come from the PC, in `NotesBook.json`: with an
older NotesBook there, only Today shows.

## What the app writes

In the phone app's folder (`Health/Phone` by default; see [Vault roles and habits](vault-roles-and-habits.md)):

- `YYYY-MM Phone log.md`, one per month: steps and workouts per day;
- one file per month for each other data type a habit uses (sleep, hydration, weight, resting heart rate, distance,
  active calories, mindfulness minutes, heart rate variability, body fat, floors climbed), such as
  `2026-12 Sleep (phone).md`: one line per day, like `- 2026-12-05 · duration 7.42 h`, or `no data` (never 0).
  Mindfulness needs a phone whose Health Connect has it (Android 15 and later); on others it reads `no data`;
- `YYYY-MM Period (phone).md`, only with the cycle read from the phone (Folders and notes, Cycle): the days of the
  period Health Connect has, like `- 2026-12-03 · period 1 · flow 2` (flow 1 light, 2 medium, 3 heavy, when known);
- `Phone app status.md`: when it last synced, the result, its version and whether background sync is on. The
  settings page on the PC shows it;
- `Shared notes (phone).md` (named in NotesBook's language): what you shared to the app, a line
  each, for the PC to put in the inbox (see **Quick capture** below). The app keeps a month of them;
- `Changes to notes (phone).md` (also in NotesBook's language): the names and places you asked for, for the PC to do.

Don't edit these files: the app rewrites them. In your notes it writes only what you do in it: in **Today**, in the day's
note and the task lists, and in the sections, in the notes you write in, tick or make.

**Only what your habits use.** The habits are set on the PC (settings page → **Habits**). The service writes the
data types they use into **`NotesBook.json`** at the vault root, and the app asks Health Connect for those only.
After adding a habit with a new data type (or turning on the cycle from the phone), open the app's **Settings**
(the gear at the top right): **Health Connect access** lists each access it needs, one per data type and reading in the background,
as **Allowed**, **Not allowed** or **Not on this phone**. **Allow the missing ones** asks for those; **Open Health
Connect** is where to take one back. An access not given doesn't stop the sync: the rest is read, that type's file is
left as it was, and the result says what wasn't read. Steps and workouts share the monthly log: the one not allowed keeps
its lines as they were. With no access at all, nothing is read, and the sync says so.
Sleep counts on the day you wake up: the night, not naps.

`NotesBook.json` also tells the app its folder and file names, so **it must reach the phone** with the rest of the
vault. It's a plain, visible file on purpose: Obsidian and its sync plugins skip files whose names start with a dot.

## How the vault reaches the phone

NotesBook doesn't sync the vault itself: something else carries it between the PC and the phone, and **Vault sync**
(General screen, or the setup page) tells NotesBook what. The phone app reads it from `NotesBook.json`.

| Vault sync | On the PC | On the phone | Open Home runs (with Advanced URI) |
|---|---|---|---|
| **Syncthing** (the default) | **Syncthing**, sharing the vault folder with the phone | **Syncthing-Fork**, with the same folder | Nothing: Syncthing sends the files by itself, as they change |
| **Git** | The vault is a Git repository (a private one, on GitHub or any Git host), with the **Git** plugin | The Git plugin, with the same repository | The Git plugin's **Commit-and-sync** (commit, pull, push) |
| **Something else** | Obsidian Sync, Syncthing… | The same | Nothing of its own: set **Sync now command** if yours has one |

**Sync now command** (General screen): the Obsidian command Open Home runs, as `plugin-id:command-id` (for example
`obsidian-git:push`). Empty, it's the one in the table. An Obsidian command's id is
in its plugin's code; the Advanced URI plugin's own **Copy URI for command** shows it too.

### Setting up Syncthing

Syncthing runs on the PC and on the phone, and syncs the vault folder directly between them: no account, no cloud.
The names below are the ones in [Syncthing's documentation](https://docs.syncthing.net/intro/getting-started.html).

**On the PC**

1. Install Syncthing so that it starts at login. Syncthing has no official Windows installer;
   [Syncthing Windows Setup](https://github.com/Bill-Stewart/SyncthingWindowsSetup) installs it and starts it at
   logon (**Start Syncthing automatically when logging on**, on by default).
2. Open its page at `http://localhost:8384`. **Actions** → **Show ID** shows this PC's device ID.

**On the phone**

3. Install **Syncthing-Fork** from [F-Droid](https://f-droid.org/packages/com.github.catfriend1.syncthingfork/) (the
   official Android app was discontinued; this one carries on).
4. Let it run in the background: on most phones, Settings → Apps → Syncthing-Fork → Battery → **Unrestricted**.
   Battery savers are the most common reason a sync doesn't run; [dontkillmyapp.com](https://dontkillmyapp.com) has
   the steps for each brand.
5. In the app, add the PC as a device, with its device ID (the app can scan it as a QR code). On the PC, accept the
   phone when Syncthing asks.

**The vault folder**

6. On the PC: **Add Folder**. **Folder Label**: the vault's name. **Folder Path**: the vault folder. Share it with the
   phone, then **Save**.
7. On the phone, accept the folder when the app offers it, and give it a new, empty folder (for example
   `Documents/NotesBook`). Empty, the first sync only copies, with no conflicts.
8. Leave out Obsidian's open tabs, which it rewrites all the time on each side: in the folder's ignore patterns (the
   `.stignore` file at the folder's root, which Syncthing never syncs: add it on both devices), add

   ```
   /.obsidian/workspace.json
   /.obsidian/workspace-mobile.json
   ```

9. Once the folder is **Up to Date** on the phone, open it as a vault in Obsidian, and choose it as the vault folder in
   the NotesBook app.

**The vault is already on the phone?** Start with an empty folder anyway, and delete the old copy once the new one is
up to date.

**Versioning (optional):** with **Trash Can File Versioning** on a device, Syncthing keeps there the old version of a
file another device changed or deleted, in a `.stversions` folder. It's set per folder, on each device; off by default.

What to expect:

- Syncthing sends a change within seconds, but only while **both devices are on** and running it: what changes with
  the PC off waits until it's on again. On the PC, NotesBook also asks Syncthing to rescan the vault after each
  refresh, once the vault has been still for 15 seconds (at most two minutes after the refresh), so what it wrote and
  what you were typing go out together. There's nothing to set: it reads the address of Syncthing's web
  page, its API key and the folder that holds the vault from Syncthing's own `config.xml`. The phone app doesn't ask
  (it has no network access); there, Syncthing sees the changes by itself while it runs.
- On different networks the devices still connect, through relays if they must. Connections are always encrypted end
  to end: relays can't see the files. To sync only at home, in the phone app's Syncthing options turn off **NAT
  traversal**, **Global Discovery** and **Relaying**, and leave **Local discovery** on.
- On Windows, a network set to **Public** can force the relays: set your home network to **Private**.
- Syncthing keeps its own `.stfolder` (and `.stversions`) in the folder; Obsidian skips names that start with a dot.

Syncthing runs whether Obsidian is open or not, on either side. The Obsidian plugins sync **only while Obsidian is
open**:

- what NotesBook writes on the PC reaches the phone while Obsidian runs on the PC;
- the app's files reach the PC after you open Obsidian on the phone, and while Obsidian runs on the PC.

With Git, set the Git plugin to commit and sync on a timer (Settings → Git → Automatic), on both sides, or the
files wait until you run **Commit-and-sync**. Git has no conflict copies: when the PC and the phone changed the same
lines, the note keeps both, between `<<<<<<<` and `>>>>>>>` lines, and the agenda's status line says so for a recent
daily note. Keep the side you want and delete the markers.

## Installing the app

1. **Get the APK:**
   - from the QR code on the settings page (**Getting started**, step 5, or the **Phone** screen): it opens the
     app's download from the latest release on GitHub; or
   - **Copy the app** (on the same screens): it copies the one built on this PC to the APK folder (General; by
     default a `NotesBook-os` folder next to the vault), as `NotesBook-<version>.apk`; on the phone, open it from
     there (with Syncthing, share that folder with the phone too).
2. **Tap the APK.** Android asks to allow the browser (or the file manager) to install apps: allow it, then
   **Install** (or **Update**).

### Samsung Auto Blocker

On Samsung phones, **Auto Blocker** blocks apps from outside the Galaxy Store and Play Store. To install:

1. Settings → Security and privacy → **Auto Blocker** → turn it off.
2. Install the app.
3. Turn Auto Blocker back on. The installed app keeps working; turn it off again only to install an update.

### Google Play Protect

Play Protect may say the app is unknown or ask to scan it, because it isn't from the Play Store: choose **More details
→ Install anyway** (or **Install without scanning**). Leave Play Protect itself on.

## Setting up the app

1. **Sources:** in the apps that record your data (Samsung Health, Google Fit, your workout app…), allow them to
   write to Health Connect: steps, exercise, and whatever else your habits use.
2. **Vault folder:** in the app, tap **Choose the vault**, then **Vault folder**, and pick the vault's
   folder on the phone (for example Internal storage → Documents → your vault): the one with `NotesBook.json` in it, and
   the same one Obsidian opens there, if you use it. The app makes its own folder in it when it isn't there yet.
3. **Health Connect permissions:** in the app's Settings, tap **Health Connect** and allow what it asks
   for and, if offered, **access in the background**. To check later: Settings → Security and privacy → Privacy →
   **Health Connect** → App permissions → NotesBook.
4. **Battery:** Settings → Apps → NotesBook → Battery → **Unrestricted**. On Samsung, also Settings → Battery →
   Background usage limits → **Never sleeping apps** → add NotesBook. Otherwise the phone may delay or skip the
   background runs.

**Settings** (the gear at the top right) starts with when the app last synced, with a pill as on the settings page: **synced** (green), **late**
(amber: no sync for a day), **never synced**, or **failed** (red). It's light or dark as the phone is, in the settings
page's colours. Below it, as on the widget's status line, whether your data is on the PC (with **tap Open Home to send it** when
it isn't, and **tap Sync now to sync** after a day without a sync), then what the sync read as tiles (steps today, workouts, the days with each other type) and what it
changed. **Open Home** opens the vault's Home note in Obsidian. Until the vault folder and Health Connect are set up,
a line under the sync says what's missing. Further down are the connection, where each row opens what changes it, the
widget's look, the notifications and what the app does.

**With a sync plugin (Git, for example), install the Advanced URI plugin in Obsidian on the phone.** The sync plugins don't notice files written from
outside Obsidian, so the app's files wait on the phone until something makes them sync. With Advanced URI, **Open
Home** also runs the vault sync's command (the Git plugin's **Commit-and-sync**, for example). Without it, Open Home
only opens Obsidian, and you run it yourself from the command palette.

With Syncthing there's no command to run, and no need for Advanced URI: Open Home only opens Obsidian, and Syncthing
sends the app's files as they change, while the PC is on.

**Remind me to send files to the PC** (Settings → Notifications, off by default): after a background sync that
changed the files, the app shows one silent notification; tapping it does what Open Home does. It goes away when you
tap it, when you use Open Home, or once the PC has the files. Turning it on asks to allow notifications. With
Syncthing the files go by themselves, so the app hides this setting and never shows the notification. With the
widget on the home screen there's no notification either: the widget's status line says the same, with its ↗.

**The app's icon** is the notebook with no background and a dark cover, with a light edge in the dark mode. It changes when you
open the app, or when it next syncs. Some home screens put a circle of their own behind it.

**The widget** (4×2, or resized from 4×1 to taller): on the home screen, long-press → Widgets → NotesBook. It shows,
light or dark as the phone is:

- the last sync's pill (synced, late, never synced, failed), and three buttons: **＋**, a new note for the PC's inbox
  (see **Quick capture** below); **Open Home**, which does what the
  app's button does (Obsidian at Home, and with Advanced URI the vault sync, which sends the files to the PC), and
  **sync**, which syncs right there when Health Connect lets the app read in the background and otherwise opens the
  app, which syncs as it opens;
- a status line, when there's something to do: **Last synced 2 days ago · tap ⟳ to sync** (amber) after a day
  without a sync; **On its way to the PC** (grey) for the first hour after a sync the PC doesn't have, while the
  vault sync carries it; then **Not on the PC yet · tap ↗ to send it** (amber): Open Home reloads Obsidian, and the
  vault sync sends the files. When the PC has the phone's latest sync the pill already says **synced**, so the line
  makes room for the PC's items, or says **All on the PC · nothing to do** when there are none (the 4×1 widget
  then shows the app's name and a green bar). The PC tells the
  phone what it has through `NotesBook.json`, which comes back with the vault sync too;
- what needs attention on the PC, as in the **From the PC** card: tapping a line opens its note. The PC saying the
  phone's files haven't reached it, or that the phone hasn't synced, is left out, since the status line says so.

It's redrawn after each sync and every 30 minutes, so a sync that stopped shows as **late** without opening the app.
Tapping anywhere else opens the app. Its layout follows its height:

- **taller (3 rows or more):** the status and each item as cards that share the height, each with a bar in its
  colour, as a calendar widget marks its events;
- **4×2:** the status line and the most urgent item, or the two most urgent items when there's nothing to do,
  with **+2** when there are more;
- **4×1:** one line: **NotesBook** and a green bar when all is well; **NotesBook** and the pill while syncing, late or
  failed; or, with something to do, the pill and what (**Not on the PC**, **Not synced**). Then how many things need
  attention on the PC, with the most urgent's colour bar, and the buttons. The data on its way to the PC isn't
  mentioned: there's nothing to do for it.

**Widget look** (in Settings, or the widget's own settings from a long press on Android 12 and later) sets how
see-through its background and its cards are; the widget changes as the sliders move.

**From the PC:** the app shows what needs attention on the PC (the same list as the tray icon's menu) under **From
the PC**, as the widget's cards; tapping one opens its note in Obsidian. As on the widget, the PC saying the phone's
files haven't reached it is left to the status line above. **Notifications from the PC** (Settings → Notifications)
notifies once when this week's review is ready, and when this phone's files haven't reached the PC; that one not with
the widget on the home screen, whose status line says it.

**Quick capture:** share a link or a text from any app to **NotesBook inbox** (Android's Share), or tap the widget's
**＋**. A small window takes a title (optional) and the text; **Save to the inbox** adds it to the app's shared-notes
file. When that file reaches the PC with the vault sync, the next refresh makes a note of it in the inbox: named after
the title, or the text's first line, or a link's site and page (`example.com – lemon cake`), or "Quick note" and the
time. Each one is made once, even if you've moved the note out of the inbox since. A link to a book, film, series or
game (StoryGraph, Goodreads, Letterboxd, Trakt, TMDB, Backloggd, IGDB) makes a media note instead, and one to a
tabletop game being played (YouTube, Twitch) a liveplay's note. With a recipes' section,
a link can go there instead, with the button **Save to** and the section's name: see **Quick capture** and **Liveplays** in [How it works](how-it-works.md).

## When it syncs

Every 3 hours in the background (when the phone's Health Connect allows reading in the background), when you open the
app, and with **Sync now**. Each run rewrites the last 7 days, so late data and corrections are picked up; older days
stay as they are.

- **Steps** are Health Connect's daily total, which counts phone and watch steps once.
- **Workouts** recorded by two apps at the same time (overlapping by at least half of the shorter one) appear once.

## Updates

When a new version of the app is released, the PC downloads it from GitHub and puts it in the APK folder
(`NotesBook-os` next to the vault unless you changed it on the General screen), keeping it only if it matches the
release's SHA-256. The app then says which file to open: open it from the phone's file manager. Android offers **Update**, and the app
keeps its folder and permissions.

The app itself never downloads anything: it has no internet access. If the PC can't put the file there (no APK
folder, or the download failed), the app shows the release's download link instead, for the phone's browser.

## Privacy

The app has no internet permission: it can't send anything anywhere. It only reads Health Connect (the types your
habits use, with your permission) and never writes to it. In the vault folder you chose, it reads what the notebook
shows and writes its own files and what you tick, type or add. Its copies of the notes it changed stay on the phone,
and go when you remove the app.

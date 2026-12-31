# Questions

Short answers to what is asked most. Names in bold, such as **Settings → Accounts**, say where to go.

## The notebook

### What happens if I close the window?

Nothing is lost. The window closes, and NotesBook goes on in the background: it still updates your day and still warns
you. Click its icon, next to the clock, to open it again. To stop it altogether, right-click the icon and choose **Quit
(stops syncing)**.

### Do I still need Obsidian?

No. You can start a notebook here, and read and write your notes, without ever installing it. Obsidian is still where
you delete notes for good, and where its plugins work, if you want those. Both use the same files, so you can go from one
to the other at any time.

### How do I connect the notebook to Obsidian?

In **Settings → Obsidian**. It shows what is missing, sets Obsidian's settings for you, and takes you to each plugin to
install. You open the folder in Obsidian and install the plugins yourself.

### How do I use NotesBook from Obsidian?

Open the day's note there: tick your habits and tasks, and write below the agenda. [Using NotesBook in
Obsidian](obsidian.md) has what you can type, the boards, and what to leave alone.

### Why did something I wrote in Obsidian disappear?

It was probably between two lines that begin with `%% vault-sync`. NotesBook writes what is between them again at each
refresh. Write above or below them, and it stays.

### How do I save what I write?

You don't have to: it is saved a moment after you stop typing, and the top of the note says so. If something could not
be saved, the note says that too, and the window asks before it closes.

### Why can't I find a folder among the sections?

A section is a folder at the top of your vault. When there are many, the last ones are under **More**. It may also be
turned off, in **Settings → Appearance**. Some are always left out: the one with your templates, the one the phone
app writes in, and the Inbox, which has a page of its own at the bottom of the sections.

### How do I hide a section?

Turn it off in **Settings → Appearance**, and turn it on there when you want it back. The folder and its notes stay in
your vault, and searching still finds them.

### How do I rename, add or remove a section?

In **Settings → Appearance**. **Change**, beside a section, gives it another name or removes it, and **+ New section**
makes one. The folder in your vault changes too. A removed one goes to the Archive with its notes, and you can put it back
there.

### How do I rename, move or put away a note?

Open it and choose **⋯**, at the top: **Rename**, **Move to…** or **Archive**. The links to it keep working. A note in the
Archive has **Put back** in the same place.

### How do I make new notes start from a template?

In **Settings → Appearance**, choose **Change** beside the section, and the template in **New notes start from**. The
list has the notes in your templates folder.

### How do I make a template of my own?

In **Settings → Appearance → Templates**, choose **+ New template**. Add the fields you want at the top (a date, a
status, yes or no) and the sections, and see below them how a new note looks. You can also make a copy of a
template you have. It is a note in your templates folder, so you can change it here or in Obsidian; notes already made
with it stay as they are.

### How do I change the language or the colours?

In **Settings → Appearance**. You can also choose there what the page of each section looks like. Your notes stay as
they are.

### Can the notebook be my browser's home page?

Yes. In **Settings → Appearance**, choose **Remember the browser**: the notebook opens there at an address that never
changes, `http://notesbook.localhost`. See [An address of its own in the
browser](settings.md#an-address-of-its-own-in-the-browser).

### What can I do on each page?

[How to do each thing](screens.md) lists what each one does, on the PC, on the phone and in Obsidian. [Using the
notebook](notebook.md) explains them: tasks, crafts, tabletop games, health, people and the rest.

### How do I write down a film I saw, or a book I read?

On the Today page, under **Watched, read, played, listened, made, cooked**. Choose what it was, write the title and click **Add**.

### How do I keep a rune or a tarot card each day?

Make a habit of the **text** type in **Settings → Habits**, called `Rune` or `Tarot`. Its field shows on the Today page, and
the cards themselves are notes in a folder of the page **Spirituality**.

### Why does a note not open?

The phone app writes some files by itself, and changing them would confuse it. What they hold shows on the page
**Health**. An encrypted note opens only in Obsidian.

## Google

### How do I add a Google account?

Go to **Settings → Accounts → Google**. Under **Add account**, give it a short name, such as `work`, and click **Add
account and sign in**. Your browser opens for you to sign in at Google. If this is your very first account, the
same page first asks for a file from Google: [Google setup](google-setup.md) shows how to get it.

### Why does Google say "Access blocked"?

Your Google project is still being tested, so only the accounts on its list can sign in. Add the account to that list:
[Google setup](google-setup.md) says where it is.

### Why don't I see a calendar?

Go to **Settings → Accounts → Google → Calendars**, turn the calendar on and click **Save**. If it isn't there at all, look at
**Settings → Accounts → Google**: the account may need you to sign in again, or to give a permission. Changes made at
Google show after the next update.

### Why don't I see my tasks?

Go to **Settings → Accounts → Google → Tasks**. See that **Tasks** is on for the account, and that the list you want is chosen.

### When does a task I ticked reach Google?

At the next update, a few minutes later. To send it at once, right-click the icon next to the clock and choose
**Refresh now**.

### How do I make a new task?

On the page **Tasks**: write it, choose its list and, if you like, a day. It goes to Google at the next update. NotesBook
doesn't make calendar events: do that in Google Calendar.

## Linear

### How do I connect Linear?

Make a personal API key in Linear, paste it in **Settings → Accounts → Linear**, and choose **Connect**.
You don't need a Google account. [Linear](linear.md) shows where the key is made.

### Why don't I see an issue in my agenda?

The agenda has the issues assigned to you that are in progress, or due today or earlier. To see all the open ones, turn on
**A note for each issue** in **Settings → Accounts → Linear**: they get a page with a board.

### How do I make an issue?

On the page **Tasks**, choose **Linear** as the list. In Obsidian, write a task with `#linear`. Linear gets it, and the two
are ticked together.

### How do I change an issue, or give it to someone?

Choose **Change** beside it, in **Today** or **Tasks**: its state, its priority, its day and who it is for. In Obsidian, change
the properties of its note, or drag its card on the board.

### Can others see what I write in an issue's note?

They see the description, and a comment once you send it. What you write in the rest of the note stays in your vault.

## Habits and reminders

### How do I add a habit?

Go to **Settings → Habits**, click **Add a habit**, and save. It shows on the Today page once the day's note has it.

### Where do I see how a habit has been going?

Choose **📊 All habits**, beside the habits on the Today page. Each habit has a heatmap of the year there.

### How do I get fewer notifications?

In **Settings → Notifications**, turn off the ones you don't want. The morning summary is there too, with its time.

### What does the dot on Settings mean?

That something needs you, such as signing in again. While **More** is closed, the dot is on it. **Settings → Start** says what it is, with a button that takes you
to it.

## The phone

### How do I put NotesBook on my phone?

Go to **Settings → Phone → The app**, which has the app and what is left to do. It is for Android only.
[Phone app](phone-app.md) has every step, and [Using NotesBook on your phone](using-the-phone.md) what to do after.

### What does the phone app ask permission for, and why?

For the folder with your notes and, if your habits use them, for your steps, sleep and the like. It has no internet access,
so it can't send them anywhere. [The permissions, and why](using-the-phone.md#the-permissions-and-why) goes one by one.

### Why isn't a note on my phone yet?

NotesBook doesn't send your notes to the phone: another program does, the one chosen in **Settings → Phone → How the
vault gets there**. See that it is running on both, and that both are online.

## When something is wrong

### Something isn't working. Where do I start?

In **Settings → Start**: if NotesBook knows what is wrong, it says so there. If it says that all is well, try
**Settings → Obsidian → Vault check**, which finds what is missing and can add most of it. After that,
[Troubleshooting](troubleshooting.md) goes through each problem.

### Why does a note show two texts and ask me to choose?

The same part of the note was changed here and somewhere else, in Obsidian or on the phone. Nothing is lost: keep one,
or keep both.

### Can NotesBook spoil my notes?

It adds to them, and leaves what you wrote as it is. Even so, keep a backup of your vault, as with anything you care
about.

### How do I get a deleted note back?

Open **Trash**, behind **More** (on the phone too), and choose **Put back**. If you write in Obsidian, it is in
**Settings → Advanced → Trash**. NotesBook never empties it. [The trash](notebook.md#the-trash) says more.

### How do I keep a backup of my notes?

In **Settings → Advanced → Backup**, write a folder, on another disk if you can, and save. NotesBook copies the whole vault to
it once a day, with its own settings, and keeps the newest 14 copies. To get a note back, open the folder of an earlier day and copy the note to your
vault. [A backup of the vault](settings.md#a-backup-of-the-vault) says more.

### How do I move to another PC?

**Settings → Advanced → Move to another PC** saves your settings to a file, and reads them on the new one. The vault
itself you copy as you would any folder.
